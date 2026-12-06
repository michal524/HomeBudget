import { cp } from 'node:fs/promises';
import { build } from 'esbuild';

await cp('public', 'dist', { recursive: true });
await build({
  entryPoints: ['dashboard.jsx'],
  outfile: 'dist/dashboard.js',
  bundle: true,
  minify: true,
  define: { DEVICE_BUDGET: 'true', 'process.env.NODE_ENV': '"production"' }
});
