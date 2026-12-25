import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// Runs the app in a browser, for trying it on a PC. It is not a release build.
const web = dirname(fileURLToPath(import.meta.url))
const app = resolve(web, '..')
const shared = resolve(app, '../../shared')
const backend = process.env.API_TARGET ?? 'http://localhost:5000'

/** React Native loads images with require(). The browser needs imports. */
const imageRequires = {
  name: 'image-requires',
  enforce: 'pre',
  transform(code, id) {
    if (!/\.tsx?$/.test(id) || id.includes('node_modules')) return
    const imports = []
    let out = code.replace(/require\((['"])([^'"]+\.(?:png|jpe?g|webp|gif))\1\)/g, (_, _quote, file) => {
      imports.push(`import __image${imports.length} from '${file}'`)
      return `__image${imports.length - 1}`
    })
    // The browser calls the backend through this server, so no CORS setup is needed.
    if (id.endsWith('/src/api.ts')) out = out.replace(/createApiClient\('[^']+'\)/, "createApiClient('/api/v1')")
    if (out === code) return
    return { code: [...imports, out].join('\n'), map: null }
  },
}

const extensions = ['.web.tsx', '.web.ts', '.web.js', '.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json']

/**
 * The app names the live server, which refuses a browser page. In the preview its requests go
 * through the proxy below instead: to the backend on this PC, or to the one in API_TARGET.
 */
const previewApi = {
  name: 'preview-api',
  transform: (code, id) =>
    id.endsWith('/src/api.ts')
      ? { code: code.replace('https://infinitysuperaap.com/api/v1', '/api/v1'), map: null }
      : undefined,
}

export default defineConfig(({ mode }) => ({
  root: web,
  plugins: [imageRequires, previewApi],
  define: { __DEV__: JSON.stringify(mode !== 'production'), global: 'globalThis' },
  resolve: {
    extensions,
    dedupe: ['react', 'react-dom', 'zod'],
    alias: [
      { find: /^react-native$/, replacement: resolve(web, 'react-native.js') },
      { find: 'react-native-razorpay', replacement: resolve(web, 'razorpay.js') },
      ...['contracts', 'mobile-core', 'mobile-ui', 'tokens'].map((name) => ({
        find: `@shared/${name}`,
        replacement: resolve(shared, name),
      })),
    ],
  },
  optimizeDeps: {
    // Some React Native packages keep JSX in .js files.
    rolldownOptions: { resolve: { extensions }, moduleTypes: { '.js': 'jsx' } },
  },
  server: {
    port: 5176,
    strictPort: true,
    fs: { allow: [app, shared] },
    proxy: {
      '/api': {
        target: backend,
        changeOrigin: true,
        configure: (proxy) => proxy.on('proxyReq', (request) => request.removeHeader('origin')),
      },
    },
  },
}))
