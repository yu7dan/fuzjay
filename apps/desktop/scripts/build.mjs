// Build the desktop app: main process (ESM) + preload (CJS, required by sandboxed windows) + renderer (Vite).
import { build as esbuild, context } from 'esbuild'
import { build as viteBuild } from 'vite'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const watch = process.argv.includes('--watch')
const common = { bundle: true, platform: 'node', target: 'node22', conditions: ['@fuzjay/source'], external: ['electron'], logLevel: 'warning', sourcemap: watch }
const targets = [
  { ...common, entryPoints: [join(root, 'src/main/main.ts')], outfile: join(root, 'dist/main.mjs'), format: 'esm' },
  { ...common, entryPoints: [join(root, 'src/preload/preload.ts')], outfile: join(root, 'dist/preload.cjs'), format: 'cjs' },
]

if (watch) {
  for (const t of targets) await (await context(t)).watch()
  console.log('watching main + preload')
} else {
  await Promise.all(targets.map((t) => esbuild(t)))
  await viteBuild({ configFile: join(root, 'vite.config.ts'), logLevel: 'warn' })
  console.log('built apps/desktop/dist')
}
