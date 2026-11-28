// Renderer build. Main and preload are bundled by scripts/build.mjs with esbuild.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react()],
  resolve: { conditions: ['@fuzjay/source'] },
  build: { outDir: '../../dist/renderer', emptyOutDir: true, target: 'chrome140' },
  server: { port: 5199, strictPort: true },
})
