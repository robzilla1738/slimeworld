#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/opt/llvm/bin:/opt/homebrew/opt/lld/bin:$PATH"
compiler=${SLIME:-../slime-v008/target/release/slime}
if [ ! -x "$compiler" ]; then compiler=${SLIME:-slime}; fi
version=$("$compiler" --version)
echo "$version"
test "$version" = "slime 0.0.8" || { echo "Set SLIME to a 0.0.8 binary." >&2; exit 1; }
mkdir -p build dist
build() {
    "$compiler" build "$@" --offline --lib --target web --release --opt speed --out build >/dev/null
}
build . --host-allocator &
client=$!
build shaders --emit-shaders --emit-glsl-es &
graphics=$!
build acoustics --host-allocator &
audio=$!
build fauna --host-allocator &
zoo=$!
build botany.slime --host-allocator
wait "$client"
wait "$graphics"
wait "$audio"
wait "$zoo"
"$compiler" inspect layout . --type Client --target web --json >build/client.json
"$compiler" inspect layout acoustics --type Engine --target web --json >build/engine.json
"$compiler" inspect layout fauna --type Studio --target web --json >build/studio.json
# Embed all compiled resources. No fetches or server needed at play time.
{
    cat web/page.html
    for file in slimeworld botany fauna acoustics; do
        printf '<script id="%s" type="application/wasm">' "$file"
        base64 < "build/$file.wasm" | tr -d '\n'
        printf '</script>\n'
    done
    printf '<script id="worklet" type="text/plain">'
    cat web/worklet.mjs
    printf '</script>\n'
    node -e '
      const fs = require("node:fs")
      const manifest = require("./build/alpine.manifest.json")
      const programs = {}
      // The programs share most of their functions, so each is kept once.
      // Most have a few near twins, which pack to nothing if they lie together.
      const sources = manifest.glsl_es.entry_points.map(({file}) => fs.readFileSync("build/"+file,"utf8").split(/(?<=\n}\n)/))
      const name = f => f.match(/\w+(?=\()/)?.[0] ?? ""
      const functions = [...new Set(sources.flat())].sort((a,b) => name(a) < name(b) ? -1 : name(a) > name(b) ? 1 : 0)
      const number = new Map(functions.map((f,i) => [f,i]))
      for (const [i,entry] of manifest.glsl_es.entry_points.entries()) {
        const {textures, uniform_blocks} = entry
        programs[entry.source_name.replace(/^__module_.*_[0-9]+_/, "")] = {textures,uniform_blocks,code:sources[i].map(f => number.get(f))}
      }
      const bytes = require("./build/client.json").cpu_size_bytes
      const engine = require("./build/engine.json").cpu_size_bytes
      const floats = manifest.uniforms[0].byte_size / 4
      const {cpu_size_bytes, fields} = require("./build/studio.json")
      const studio = {bytes: cpu_size_bytes, ...Object.fromEntries(fields.map(f => [f.name, f.cpu_offset]))}
      console.log(`<script type="module">\nconst bundle = ${JSON.stringify({functions,programs,bytes,engine,floats,studio})}`)
    '
    cat web/yard.mjs web/pictures.mjs web/lamps.mjs web/device.mjs web/canvas.mjs web/host.mjs
    printf '</script>\n</html>\n'
} >dist/index.html
wc -c dist/index.html
