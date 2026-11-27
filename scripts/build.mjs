// Bundle each program into one runnable file. Sources are read straight from the packages
// (`@fuzjay/source` condition), so no per-package build step is needed.
import { build } from 'esbuild'
import { chmod } from 'node:fs/promises'

const PROGRAMS = [
  { entry: 'apps/daemon/src/bin.ts', out: 'apps/daemon/dist/fuzjay-daemon.mjs' },
  { entry: 'apps/cli/src/bin.ts', out: 'apps/cli/dist/fuzjay.mjs' },
  { entry: 'apps/hook-shim/src/bin.ts', out: 'apps/hook-shim/dist/fuzjay-hook.mjs' },
  { entry: 'apps/mcp/src/bin.ts', out: 'apps/mcp/dist/fuzjay-mcp.mjs' },
]

for (const { entry, out } of PROGRAMS) {
  await build({
    entryPoints: [entry],
    outfile: out,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    conditions: ['@fuzjay/source'],
    // Native modules cannot be bundled; they are resolved from node_modules at run time.
    external: ['@number0/iroh'],
    banner: {
      js: "#!/usr/bin/env node\nimport { createRequire as __fjRequire } from 'node:module'; const require = __fjRequire(import.meta.url);",
    },
    logLevel: 'warning',
  })
  await chmod(out, 0o755)
  console.log(`built ${out}`)
}
