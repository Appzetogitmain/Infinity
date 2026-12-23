import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url))

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@contracts\//, replacement: `${at('../shared/contracts')}/` },
      { find: /^@\//, replacement: `${at('./src')}/` },
      { find: /^zod$/, replacement: at('./node_modules/zod/index.js') },
    ],
  },
  test: {
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['src/**/*.test.ts'], exclude: ['src/**/*.int.test.ts'] },
      },
      // Needs PostgreSQL and Redis from .env
      { extends: true, test: { name: 'integration', include: ['src/**/*.int.test.ts'] } },
    ],
  },
})
