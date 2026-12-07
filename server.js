import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import { writeFileSync, rmSync } from 'node:fs';
import { clubRouter } from './club-api.js';
import { gmailMailer } from './mail/gmail.js';
import { pool, demoEmail } from './database/connection.js';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

const localToken=process.env.HOMEBUDGET_LOCAL_TOKEN;
const installed=Boolean(localToken);
if(installed&&!/^[a-f0-9]{64}$/.test(localToken)) throw new Error('Nieprawidłowy klucz lokalnego serwera.');
const marker=process.env.HOMEBUDGET_RUNNING_FILE;
if(installed){
  if(!marker) throw new Error('Brak pliku blokady lokalnego serwera.');
  writeFileSync(marker,String(process.pid),{flag:'wx',mode:0o600});
  process.on('exit',()=>{try{rmSync(marker,{force:true});}catch{}});
}
const root = fileURLToPath(new URL('.', import.meta.url));
const bundle = await build({ absWorkingDir: root, entryPoints: ['dashboard.jsx','club.jsx'], outdir:'dist', bundle: true, minify: true, write: false, define: { 'process.env.NODE_ENV': '"production"', LOCAL_INSTALLATION: JSON.stringify(installed) } });
const app = express();
const mailer=gmailMailer();
// Only log configuration status, never credentials, addresses or codes.
if(installed)console.log('HomeBudget SMTP: '+(mailer.configured?'konfiguracja wczytana (wysyłka niezweryfikowana)':'brak lub nieprawidłowy Poczta.json w katalogu instalacji'));
const router=clubRouter({mailer});
app.use('/api/club', router);
if(installed){
  app.use('/api/local-control',(req,res,next)=>{
    const token=req.get('X-HomeBudget-Control')||'';
    res.set('Cache-Control','no-store');
    if(!/^[a-f0-9]{64}$/.test(token)||!timingSafeEqual(Buffer.from(token),Buffer.from(localToken))) return res.sendStatus(403);
    next();
  });
  app.get('/api/local-control/status',(_req,res)=>res.json({ready:true,version:process.env.HOMEBUDGET_RELEASE||'dev'}));
  app.post('/api/local-control/stop',(_req,res)=>{res.set('Connection','close').sendStatus(204);shutdown();});
}
app.get('/api/demo', async (_req, res) => {
  if(installed) return res.status(503).json({error:'Budżet osobisty MySQL nie jest częścią lokalnej instalacji instytucji.'});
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
const server=app.listen(Number(process.env.PORT || 3000), '127.0.0.1', function () {
  console.log('HomeBudget: http://127.0.0.1:' + this.address().port);
});

let closing=false;
function shutdown(){
  if(closing)return;
  closing=true;
  server.close(async error=>{
    try{router.closeDatabase();await pool.end();}catch(e){console.error(e.message);process.exitCode=1;}
    if(error){console.error(error.message);process.exitCode=1;}
  });
}
process.on('SIGINT',shutdown);
process.on('SIGTERM',shutdown);
