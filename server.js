import express from 'express';
import { clubRouter } from './club-api.js';
import { pool, demoEmail } from './database/connection.js';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const bundle = await build({ absWorkingDir: root, entryPoints: ['dashboard.jsx','club.jsx'], outdir:'dist', bundle: true, minify: true, write: false, define: { 'process.env.NODE_ENV': '"production"' } });
const app = express();
app.use('/api/club', clubRouter());
app.get('/api/demo', async (_req, res) => {
  try {
    const [rows] = await pool.execute(`
      SELECT t.id, t.booked_on AS date, COALESCE(t.description, c.name) AS title, c.name AS category,
             IF(t.kind = 'expense', -CAST(t.amount_cents AS SIGNED), t.amount_cents) AS cents
      FROM transactions t
      JOIN users u ON u.id = t.user_id
      JOIN categories c ON c.id = t.category_id
      WHERE u.role = 'demo' AND u.email = ?
        AND t.booked_on >= '2026-12-01' AND t.booked_on < '2027-01-01'
      ORDER BY t.booked_on DESC, t.id DESC
    `, [demoEmail]);
    res.json(rows);
  } catch (error) {
    console.error('Błąd odczytu bazy HomeBudget', error.code);
    res.status(503).json({ error: 'Baza danych jest chwilowo niedostępna.' });
  }
});
for (const file of bundle.outputFiles) {
  const name = file.path.split(/[\\/]/).pop();
  app.get('/' + name, (_req, res) => res.type('js').send(file.text));
}
app.use(express.static(root + 'public'));
app.listen(Number(process.env.PORT || 3000), '127.0.0.1', function () {
  console.log('HomeBudget: http://127.0.0.1:' + this.address().port);
});
