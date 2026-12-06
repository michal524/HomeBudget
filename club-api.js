import { directoryQuery, profileSchema, profileValues, saveProfile } from './database/profiles.js';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { promisify } from 'node:util';
import { schema, departmentSchema, departmentChange, departmentQuery, employeeExpenses, allBudgets, decisionHistory, pendingQueue, addExpense, decideExpense, decisionParams, validRequest } from './database/club.js';

const derive = promisify(scrypt);
export function clubRouter() {
  const directory = new URL('./.club-data/', import.meta.url);
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(process.env.CLUB_DB_PATH || new URL('budget.sqlite', directory));
  db.exec(schema + departmentSchema + ';' + profileSchema);
  db.exec('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id), expires INTEGER NOT NULL) STRICT');
  const app = express.Router();
  app.use(express.json({limit: '8kb'}));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (req.method === 'POST' && !req.is('application/json')) return res.sendStatus(415);
    next();
  });
  const digest = token => createHash('sha256').update(token).digest('hex');
  function sessionKey(req) {
    const value = req.headers.cookie?.match(/(?:^|;\s*)club_session=([a-f0-9]{64})(?:;|$)/);
    return digest(value?.[1] || '');
  }
  function snapshot(member) {
    const {role} = db.prepare('SELECT role FROM members WHERE id=?').get(member.id);
    const dept = db.prepare('SELECT department_id FROM assignments WHERE member_id=?').get(member.id);
    const result = { id:member.id,login:member.login,role,department:dept ? db.prepare(departmentQuery).get(dept.department_id) : null,
      requests:db.prepare(employeeExpenses).all(member.id),
      legacy:db.prepare('SELECT purpose,cents,status FROM requests WHERE member_id=?').all(member.id) };
    result.own = db.prepare('SELECT * FROM member_profiles WHERE member_id=?').get(member.id);
    if (role === 'treasurer') result.queue = db.prepare(pendingQueue).all();
    if (role === 'treasurer' || result.own?.view_budgets) result.budgets = db.prepare(allBudgets).all();
    if (role === 'treasurer' || result.own?.view_history) result.history = db.prepare(decisionHistory).all();
    if (role === 'admin') {
      result.departments = db.prepare('SELECT id,name,budget_cents FROM departments ORDER BY name').all();
      result.users = db.prepare(directoryQuery).all();
    }
    return result;
  }
  for (const action of ['register', 'login']) {
    app.post('/' + action, async (req, res) => {
      const login = req.body?.login?.trim?.();
      const password = req.body?.password;
      if (typeof login !== 'string' || !/^[\p{L}\p{N}_.-]{3,48}$/u.test(login) ||
          typeof password !== 'string' || password.length < 8 || password.length > 128)
        return res.status(400).json({error:'Login musi mieć 3–48 znaków, a hasło 8–128 znaków.'});
      let member = db.prepare('SELECT * FROM members WHERE login=?').get(login);
      const salt = action === 'login' && member ? member.password_hash.split(':')[0] : randomBytes(16).toString('hex');
      const hash = await derive(password, salt, 64);
      if (action === 'register') {
        member = { id: randomUUID(), login };
        const added = db.prepare('INSERT INTO members(id,login,password_hash) VALUES(?,?,?) ON CONFLICT(login) DO NOTHING')
          .run(member.id, login, salt + ':' + hash.toString('hex'));
        if (!added.changes) return res.status(409).json({error:'Ten login jest już zajęty.'});
      } else if (!member || !timingSafeEqual(hash, Buffer.from(member.password_hash.split(':')[1], 'hex'))) {
        return res.status(401).json({error:'Sprawdź login i hasło.'});
      }
      const token = randomBytes(32).toString('hex');
      const lifetime = 8 * 60 * 60 * 1000;
      db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(Date.now(), sessionKey(req));
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(token), member.id, Date.now()+lifetime);
      res.cookie('club_session', token, { httpOnly:true, sameSite:'strict', secure:!!process.env.CODESPACES || req.secure,
        path:'/api/club', maxAge:lifetime }).json(snapshot(member));
    });
  }
  app.post('/logout', (req,res) => {
    db.prepare('DELETE FROM sessions WHERE token=?').run(sessionKey(req));
    res.clearCookie('club_session',{path:'/api/club'}).sendStatus(204);
  });
  app.use((req,res,next) => {
    req.member = db.prepare('SELECT m.id,m.login,m.role FROM members m JOIN sessions s ON s.member_id=m.id WHERE s.token=? AND s.expires>?')
      .get(sessionKey(req),Date.now());
    if (!req.member) return res.status(401).json({error:'Zaloguj się do budżetu koła.'});
    next();
  });
  app.get('/', (req,res) => res.json(snapshot(req.member)));
  app.post('/requests', (req,res) => {
    const input = req.body;
    const assigned = db.prepare('SELECT department_id FROM assignments WHERE member_id=?').get(req.member.id);
    if (req.member.role !== 'member' || !assigned) return res.status(403).json({error:'Wymagane przypisanie pracownika do wydziału.'});
    if (!validRequest(input)) return res.status(400).json({error:'Sprawdź kwotę i cel zakupu.'});
    db.prepare(addExpense).run(randomUUID(),assigned.department_id,req.member.id,input.purpose.trim(),input.cents);
    res.status(201).json(snapshot(req.member));
  });
  function saveDepartment(req,res) {
    if (req.member.role !== 'admin') return res.status(403).json({error:'Wymagane konto administratora.'});
    let change;
    try { change = departmentChange(req.body,req.params.id); }
    catch (error) { return res.status(400).json({error:error.message}); }
    if (!db.prepare(change.sql).run(...change.params).changes)
      return res.status(409).json({error:change.conflict});
    res.status(req.params.id ? 200 : 201).json(snapshot(req.member));
  }
  app.post('/departments',saveDepartment);
  app.post('/departments/:id',saveDepartment);
  app.post('/users/:id', (req,res) => {
    if (req.member.role !== 'admin') return res.status(403).json({error:'Wymagane konto administratora.'});
    const { role,departmentId } = req.body ?? {};
    const target = db.prepare('SELECT role FROM members WHERE id=?').get(req.params.id);
    if (!target || (req.params.id === req.member.id && role !== 'admin') || !['member','treasurer','admin'].includes(role) ||
        (departmentId !== null && (typeof departmentId !== 'string' || !db.prepare('SELECT id FROM departments WHERE id=?').get(departmentId))))
      return res.status(400).json({error:'Wybierz konto, rolę i wydział.'});
    let values;
    try { if (req.body.profile !== undefined) values = profileValues(req.params.id,req.body.profile); }
    catch (error) { return res.status(400).json({error:error.message}); }
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('UPDATE members SET role=? WHERE id=?').run(role,req.params.id);
      if (values) db.prepare(saveProfile).run(...values);
      if (departmentId === null) db.prepare('DELETE FROM assignments WHERE member_id=?').run(req.params.id);
      else db.prepare('INSERT INTO assignments VALUES(?,?) ON CONFLICT(member_id) DO UPDATE SET department_id=excluded.department_id')
        .run(req.params.id,departmentId);
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
    res.json(snapshot(req.member));
  });
  app.post('/requests/:id/decision', (req,res) => {
    if (req.member.role !== 'treasurer') return res.status(403).json({error:'Wymagane konto skarbnika.'});
    const params = decisionParams(req.body, req.member.id, req.params.id);
    if (!params) return res.status(400).json({error:'Odrzucenie wymaga podania powodu (do 255 znaków).'});
    if (!db.prepare(decideExpense).run(...params).changes)
      return res.status(409).json({error:'Zgłoszenie jest rozstrzygnięte, niedostępne lub brakuje środków.'});
    res.json(snapshot(req.member));
  });
  app.closeDatabase = () => db.close();
  return app;
}
