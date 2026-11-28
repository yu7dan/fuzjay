// Development: Vite dev server for the renderer, esbuild watch for main/preload, then Electron.
import { spawn } from 'node:child_process'
import { createServer } from 'vite'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import electron from 'electron'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const server = await createServer({ configFile: join(root, 'vite.config.ts') })
await server.listen()
const url = `http://localhost:${server.config.server.port}/`
spawn(process.execPath, [join(root, 'scripts/build.mjs'), '--watch'], { stdio: 'inherit' })
await new Promise((r) => setTimeout(r, 1200))
const app = spawn(String(electron), [root], {
  stdio: 'inherit',
  env: { ...process.env, FUZJAY_RENDERER_URL: url, FUZJAY_OPEN_MAIN: '1' },
})
app.on('exit', () => process.exit(0))
