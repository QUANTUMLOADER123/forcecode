/* Package the desktop app into a portable folder with Forcecode.exe.
 *
 *   node scripts/build-exe.mjs               → Windows x64 (default)
 *   node scripts/build-exe.mjs darwin arm64  → macOS Apple Silicon
 *   node scripts/build-exe.mjs linux x64     → Linux
 *
 * Uses @electron/packager: it repackages the official prebuilt Electron
 * runtime (downloaded from GitHub releases on YOUR machine) — no compiler
 * required. Output: release/Forcecode-<platform>-<arch>/
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

const platform = process.argv[2] || 'win32'
const arch = process.argv[3] || 'x64'
const ELECTRON_VERSION = '33.2.0'

if (!existsSync(path.join(process.cwd(), 'dist', 'index.html'))) {
  console.error('dist/index.html not found — run `npm run build` first.')
  process.exit(1)
}

const args = [
  '-y',
  `@electron/packager@13.0.1`,
  '.',
  'Forcecode',
  `--platform=${platform}`,
  `--arch=${arch}`,
  `--electron-version=${ELECTRON_VERSION}`,
  '--out=release',
  '--overwrite',
  '--app-version=1.0.0',
  // The desktop app ships only the shell + built assets — everything else
  // (sources, tests, docs, tooling) stays out of the package.
  '--ignore=^/release($|/)',
  '--ignore=^/node_modules($|/)',
  '--ignore=^/src($|/)',
  '--ignore=^/scripts($|/)',
  '--ignore=^/docs($|/)',
  '--ignore=^/\\.git($|/)',
  '--ignore=^/smoke-.*\\.png$',
]

console.log(`Packaging Forcecode for ${platform}-${arch} (Electron ${ELECTRON_VERSION})...`)
const r = spawnSync('npx', args, {
  stdio: 'inherit',
  shell: process.platform === 'win32', // npx.cmd on Windows
})
if (r.status !== 0) process.exit(r.status ?? 1)

const exe =
  platform === 'win32'
    ? `release/Forcecode-${platform}-${arch}/Forcecode.exe`
    : `release/Forcecode-${platform}-${arch}/Forcecode`
console.log(`\nГотово: ${exe}`)
