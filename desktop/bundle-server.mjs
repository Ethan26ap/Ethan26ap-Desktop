import { build } from 'esbuild';
import fs from 'node:fs';

await build({
  entryPoints: ['server.ts'],
  outfile: 'server-bundle/server.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  external: ['vite', 'pg-native'],
  define: { 'process.env.NODE_ENV': '"production"' },
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});

await build({
  entryPoints: ['desktop/main.cjs'],
  outfile: 'server-bundle/main.cjs',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  external: ['electron'],
});
fs.copyFileSync('desktop/preload.cjs', 'server-bundle/preload.cjs');
