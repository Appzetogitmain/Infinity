import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const shared = fileURLToPath(new URL('../shared', import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@shared': shared },
    // Code in shared/ uses this panel's copy of these packages.
    dedupe: ['react', 'react-dom', 'zod'],
  },
  server: {
    fs: { allow: ['.', shared] },
    // With VITE_API_URL=/api/v1 the panels use the server below through this computer, which the live server
    // allows. It does not allow a page on localhost to call it directly.
    proxy: { '/api': { target: process.env.API_TARGET ?? 'https://infinitysuperapp.com', changeOrigin: true } },
  },
})
