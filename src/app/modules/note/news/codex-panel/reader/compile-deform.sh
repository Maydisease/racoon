#!/bin/sh
# Optional rebuild of the embedded solver after editing deform.c.
set -eu
cd "$(dirname "$0")"
work="$(mktemp -d)"
trap 'rm -f "$work/deform.o" "$work/deform.wasm"; rmdir "$work"' EXIT
zig cc -target wasm32-freestanding -O3 -fno-math-errno -fno-builtin -ffp-contract=off \
  -c deform.c -o "$work/deform.o"
zig wasm-ld --no-entry --export-dynamic --allow-undefined --export=__heap_base \
  --initial-memory=4194304 --max-memory=4194304 --strip-all "$work/deform.o" -o "$work/deform.wasm"
node - "$work/deform.wasm" <<'NODE'
const fs = require('node:fs');
const bytes = fs.readFileSync(process.argv[2]);
if (!WebAssembly.validate(bytes)) throw Error('Invalid reader solver');
fs.writeFileSync('kernel.js', 'export default ' + JSON.stringify(bytes.toString('base64')) + '\n');
NODE
