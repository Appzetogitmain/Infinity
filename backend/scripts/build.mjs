import { build } from 'esbuild'

await build({
  entryPoints: ['src/server.ts', 'src/worker.ts'],
  outdir: 'dist',
  bundle: true,
  splitting: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  // npm packages stay in node_modules; our own code and shared/ are bundled.
  plugins: [
    {
      name: 'external-packages',
      setup(b) {
        b.onResolve({ filter: /^[^./]/ }, ({ path, kind }) =>
          kind === 'entry-point' || path.startsWith('@/') || path.startsWith('@contracts/') || /^[A-Za-z]:/.test(path)
            ? undefined
            : { path, external: true }
        )
      },
    },
  ],
})
