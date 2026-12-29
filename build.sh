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
        # Packed before base64: the page is a third smaller on the way.
        printf '<script id="%s" type="application/gzip">' "$file"
        gzip -9 -n -c "build/$file.wasm" | base64 | tr -d '\n'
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
      const functions = new Map()
      const parts = code => code.split(/(?<=\n}\n)/).map(f => {
        if (!functions.has(f)) functions.set(f, functions.size)
        return functions.get(f)
      })
      for (const entry of manifest.glsl_es.entry_points) {
        const {file, textures, uniform_blocks} = entry
        programs[entry.source_name.replace(/^__module_.*_[0-9]+_/, "")] = {textures,uniform_blocks,code:parts(fs.readFileSync("build/"+file,"utf8"))}
      }
      const bytes = require("./build/client.json").cpu_size_bytes
      const engine = require("./build/engine.json").cpu_size_bytes
      const floats = manifest.uniforms[0].byte_size / 4
      const {cpu_size_bytes, fields} = require("./build/studio.json")
      const studio = {bytes: cpu_size_bytes, ...Object.fromEntries(fields.map(f => [f.name, f.cpu_offset]))}
      console.log(`<script type="module">\nconst bundle = ${JSON.stringify({functions:[...functions.keys()],programs,bytes,engine,floats,studio})}`)
    '
    cat web/yard.mjs web/pictures.mjs web/lamps.mjs web/device.mjs web/canvas.mjs web/host.mjs
    printf '</script>\n</html>\n'
} >dist/index.html
wc -c dist/index.html
