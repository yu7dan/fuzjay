import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { conditions: ['@fuzjay/source'] },
  // Tests running in the Node environment go through the SSR resolution chain; enable the
  // source-direct condition there as well
  ssr: { resolve: { conditions: ['@fuzjay/source'] } },
  test: {
    include: ['packages/**/src/**/*.test.ts', 'apps/**/src/**/*.test.ts'],
    environment: 'node',
  },
})
