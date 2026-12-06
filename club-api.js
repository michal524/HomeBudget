import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, randomUUID, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { promisify } from 'node:util';
import { schema, eventsQuery, requestsQuery, insertRequest, validRequest } from './database/club.js';

const derive = promisify(scrypt);
export function clubRouter() {
  const directory = new URL('./.club-data/', import.meta.url);
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(process.env.CLUB_DB_PATH || new URL('budget.sqlite', directory));
  db.exec(schema);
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
    return { login: member.login, events: db.prepare(eventsQuery).all(),
      requests: db.prepare(requestsQuery).all(member.id) };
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
    req.member = db.prepare('SELECT m.id,m.login FROM members m JOIN sessions s ON s.member_id=m.id WHERE s.token=? AND s.expires>?')
      .get(sessionKey(req),Date.now());
    if (!req.member) return res.status(401).json({error:'Zaloguj się do budżetu koła.'});
    next();
  });
  app.get('/', (req,res) => res.json(snapshot(req.member)));
  app.post('/requests', (req,res) => {
    const input = req.body;
    if (!validRequest(input) || !db.prepare('SELECT id FROM events WHERE id=?').get(input.eventId))
      return res.status(400).json({error:'Sprawdź wydarzenie, kwotę i cel zakupu.'});
    db.prepare(insertRequest).run(randomUUID(),input.eventId,req.member.id,input.purpose.trim(),input.cents);
    res.status(201).json(snapshot(req.member));
  });
  return app;
}
