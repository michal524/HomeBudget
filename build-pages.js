import initSqlJs from 'sql.js';
import { writeFile } from 'node:fs/promises';
import { schema, departmentSchema } from './database/club.js';
import { cp } from 'node:fs/promises';
import { build } from 'esbuild';

await cp('public', 'dist', { recursive: true });
await cp('node_modules/sql.js/dist/sql-wasm-browser.wasm', 'dist/sql-wasm-browser.wasm');
await cp('node_modules/sql.js/LICENSE', 'dist/sql-js-LICENSE.txt');
const SQL = await initSqlJs();
const template = new SQL.Database();
try {
  template.run(schema + departmentSchema);
  template.run("INSERT INTO members(id,login,role) VALUES('local','Anna','member'), ('local-treasurer','Skarbnik demo','treasurer')");
  template.run("INSERT INTO assignments VALUES('local','it')");
  await writeFile('dist/instytucja.sqlite', template.export());
} finally { template.close(); }

await build({
  entryPoints: ['dashboard.jsx', 'club.jsx'],
  outdir: 'dist',
  bundle: true,
  minify: true,
  define: { DEVICE_BUDGET: 'true', 'process.env.NODE_ENV': '"production"' }
});
