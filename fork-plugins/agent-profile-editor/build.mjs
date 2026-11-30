// Bundles the panel (src/panel.tsx -> dist/panel.js) and the worker (src/worker.ts -> dist/worker.mjs).
// Orca loads the plugin without a build step, so dist/ is committed: `node build.mjs` writes it,
// `node build.mjs --check` fails when the committed bundle no longer matches the sources.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'esbuild'

const root = import.meta.dirname
const repoRoot = path.resolve(root, '..', '..')

const shared = {
  absWorkingDir: repoRoot,
  bundle: true,
  format: 'esm',
  legalComments: 'none',
  write: false,
  logLevel: 'warning'
}

const targets = [
  {
    out: 'dist/panel.js',
    options: {
      ...shared,
      entryPoints: ['fork-plugins/agent-profile-editor/src/panel.tsx'],
      outfile: 'fork-plugins/agent-profile-editor/dist/panel.js',
      target: 'es2022',
      jsx: 'automatic',
      jsxImportSource: 'orca',
      // `orca` is provided by Orca at runtime.
      external: ['orca', 'orca/*'],
      banner: { js: '// Built from src/panel.tsx by build.mjs. Do not edit.' }
    }
  },
  {
    out: 'dist/worker.mjs',
    options: {
      ...shared,
      entryPoints: ['fork-plugins/agent-profile-editor/src/worker.ts'],
      outfile: 'fork-plugins/agent-profile-editor/dist/worker.mjs',
      platform: 'node',
      target: 'node20',
      banner: { js: '// Built from src/worker.ts by build.mjs. Do not edit.' }
    }
  }
]

const normalize = (text) => text.replace(/\r\n/g, '\n')
const check = process.argv.includes('--check')
let stale = false

for (const { out, options } of targets) {
  const { outputFiles } = await build(options)
  const built = normalize(outputFiles[0].text)
  const file = path.join(root, out)
  if (check) {
    const committed = await readFile(file, 'utf8').then(normalize, () => null)
    if (committed !== built) {
      stale = true
      console.error(`${out} is out of date. Run: node fork-plugins/agent-profile-editor/build.mjs`)
    }
  } else {
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, built)
    console.log(`wrote ${out} (${built.length} bytes)`)
  }
}
if (stale) {
  process.exit(1)
}
