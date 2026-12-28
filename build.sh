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
build botany.slime --host-allocator
wait "$client"
wait "$graphics"
"$compiler" inspect layout . --type Client --target web --json >build/client.json
# Embed all compiled resources. No fetches or server needed at play time.
{
    cat web/page.html
    for file in slimeworld botany; do
        printf '<script id="%s" type="application/wasm">' "$file"
        base64 < "build/$file.wasm" | tr -d '\n'
        printf '</script>\n'
    done
    node -e '
      const fs = require("node:fs")
      const manifest = require("./build/alpine.manifest.json")
      const programs = {}
      for (const entry of manifest.glsl_es.entry_points) {
        const {file, textures, uniform_blocks} = entry
        programs[entry.source_name] = {textures,uniform_blocks,code:fs.readFileSync("build/"+file,"utf8")}
      }
      const bytes = require("./build/client.json").cpu_size_bytes
      const floats = manifest.uniforms[0].byte_size / 4
      console.log(`<script type="module">\nconst bundle = ${JSON.stringify({programs,bytes,floats})}`)
    '
    cat web/device.mjs web/canvas.mjs web/host.mjs
    printf '</script>\n</html>\n'
} >dist/index.html
wc -c dist/index.html
