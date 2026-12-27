const fs = require('node:fs')
const path = require('node:path')

const desktopDir = path.resolve(__dirname, '..')
const rootDir = path.resolve(desktopDir, '..')
const uiDist = path.join(rootDir, 'ui', 'dist')
const outApp = path.join(desktopDir, 'app')
const outNative = path.join(desktopDir, 'native')

if (!fs.existsSync(uiDist)) {
  console.error('Missing ui/dist — run Vite build with VITE_BASE=./ first.')
  process.exit(1)
}

fs.rmSync(outApp, { recursive: true, force: true })
fs.cpSync(uiDist, outApp, { recursive: true })
console.log(`Copied ui/dist -> ${path.relative(rootDir, outApp)}`)

// Bundle pre-built native Rust / C++ sidecar binaries when present on this machine
fs.rmSync(outNative, { recursive: true, force: true })
fs.mkdirSync(outNative, { recursive: true })
for (const rel of [
  'native/cad_fast_rs/target/release/cad_fast_rs.exe',
  'native/cad_sidecar_cpp/cad_sidecar.exe',
]) {
  const src = path.join(rootDir, rel)
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(outNative, path.basename(src)))
    console.log(`Bundled native binary: ${rel}`)
  }
}
