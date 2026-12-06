import assert from 'node:assert/strict';
import express from 'express';
import { clubRouter } from './club-api.js';

process.env.CLUB_DB_PATH = ':memory:';
const app = express();
app.use('/api/club', clubRouter());
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const url = 'http://127.0.0.1:' + server.address().port + '/api/club';
function request(path, body, cookie = '') {
  return fetch(url + path, { method:body ? 'POST' : 'GET',
    headers:{'Content-Type':'application/json', cookie}, body:JSON.stringify(body) });
}
async function account(action, login) {
  const result = await request(action,{login,password:'test-password',role:'admin'});
  assert.equal(result.status,200);
  return result.headers.get('set-cookie').split(';')[0];
}
try {
  assert.equal((await request('')).status,401);
  const a = await account('/register','member1');
  const b = await account('/register','member2');
  const item = {eventId:'workshop',purpose:'Papier',cents:15000,status:'approved'};
  const created = await request('/requests',item,a);
  assert.equal(created.status,201);
  assert.equal((await created.json()).requests[0].status,'pending');
  assert.equal((await request('/requests',{...item,cents:-1},a)).status,400);
  const other = await (await request('',undefined,b)).json();
  assert.equal(other.requests.length,0);
  assert.equal(other.events[0].pending,15000);
  assert.equal(other.events[0].spent,0);
  assert.equal((await request('/logout',{},a)).status,204);
  assert.equal((await request('',undefined,a)).status,401);
  const returned = await account('/login','member1');
  assert.equal((await (await request('',undefined,returned)).json()).requests.length,1);
  console.log('OK: konta, sesje, izolacja zgłoszeń i budżet wydarzenia.');
} finally { server.close(); }
