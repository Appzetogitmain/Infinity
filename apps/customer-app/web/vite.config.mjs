import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

// Runs the app in a browser, for trying it on a PC. It is not a release build.
const web = dirname(fileURLToPath(import.meta.url))
const app = resolve(web, '..')
const shared = resolve(app, '../../shared')
const backend = process.env.API_TARGET ?? 'https://infinitysuperapp.com'

/** React Native loads images and languages with require(). The browser needs imports. */
const fileRequires = {
  name: 'file-requires',
  enforce: 'pre',
  transform(code, id) {
    if (!/\.tsx?$/.test(id) || id.includes('node_modules')) return
    const imports = []
    let out = code.replace(/require\((['"])([^'"]+\.(?:png|jpe?g|webp|gif|json))\1\)/g, (_, _quote, file) => {
      imports.push(`import __file${imports.length} from '${file}'`)
      return `__file${imports.length - 1}`
    })
    // Home Service & Repairs reads its pages when they are opened.
    out = out.replace(/async \(\) => require\(/g, '() => import(')
    // The browser calls the backend through this server, so no CORS setup is needed.
    if (id.endsWith('/src/api.ts')) out = out.replace(/API_BASE = '[^']+'/, "API_BASE = 'http://localhost:5174/api/v1'")
    if (out === code) return
    return { code: [...imports, out].join('\n'), map: null }
  },
}

const extensions = ['.web.tsx', '.web.ts', '.web.js', '.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json']

export default defineConfig(({ mode }) => ({
  root: web,
  plugins: [fileRequires],
  define: { __DEV__: JSON.stringify(mode !== 'production'), global: 'globalThis' },
  resolve: {
    extensions,
    dedupe: ['react', 'react-dom', 'zod'],
    alias: [
      { find: /^react-native$/, replacement: resolve(web, 'react-native.js') },
      { find: 'react-native-agora', replacement: resolve(web, 'agora.js') },
      { find: 'react-native-razorpay', replacement: resolve(web, 'razorpay.js') },
      { find: 'react-native-maps', replacement: resolve(web, 'google-map.js') },
      { find: 'react-native-video', replacement: resolve(web, 'video.jsx') },
      { find: '@react-native-community/datetimepicker', replacement: resolve(web, 'date-picker.js') },
      { find: '@maplibre/maplibre-react-native', replacement: resolve(web, 'maplibre.jsx') },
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
    port: 5174,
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
