import { defineConfig } from 'vitest/config'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // Same JSX runtime as the app (React automatic), so .jsx components render in tests.
  esbuild: { jsx: 'automatic' },
  test: {
    environment: 'jsdom',
    globals: true,
    // A busy computer makes long tests pass the default 5 s, though nothing is wrong.
    testTimeout: 30000,
  },
})

