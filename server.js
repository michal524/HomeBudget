import express from 'express';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const bundle = await build({ absWorkingDir: root, entryPoints: ['dashboard.jsx'], bundle: true, minify: true, write: false, define: { 'process.env.NODE_ENV': '"production"' } });
const app = express();
const transactions = [
  ['2026-12-05', 'Zakupy spożywcze', 'Żywność', -18640],
  ['2026-12-04', 'Bilet miesięczny', 'Transport', -11000],
  ['2026-12-03', 'Czynsz', 'Mieszkanie', -175000],
  ['2026-12-02', 'Projekt graficzny', 'Zlecenia', 85000],
  ['2026-12-01', 'Wynagrodzenie', 'Praca', 540000]
].map(([date, title, category, cents]) => ({ date, title, category, cents }));
app.get('/api/demo', (_req, res) => res.json(transactions));
app.get('/dashboard.js', (_req, res) => res.type('js').send(bundle.outputFiles[0].text));
app.use(express.static(root + 'public'));
app.listen(Number(process.env.PORT || 3000), '127.0.0.1', function () {
  console.log('HomeBudget: http://127.0.0.1:' + this.address().port);
});
