import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const shared = fileURLToPath(new URL('../../shared', import.meta.url))

export default defineConfig({
  base: '/vendor/', // the panel lives at DOMAIN/vendor
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@shared': shared },
    // Code in shared/ uses this panel's copy of these packages.
    dedupe: ['react', 'react-dom', 'zod'],
  },
  server: { fs: { allow: ['.', shared] } },
})
