import assert from 'node:assert/strict';
import express from 'express';
import { clubRouter } from './club-api.js';

import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const directory = mkdtempSync(join(tmpdir(),'budget-test-'));
process.env.CLUB_DB_PATH = join(directory,'test.sqlite');
const app = express();
const router = clubRouter();
app.use('/api/club', router);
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
  const admin = await account('/register','admin-test');
  const treasury = await account('/register','treasurer-test');
  const fixture = new DatabaseSync(process.env.CLUB_DB_PATH);
  fixture.prepare("UPDATE members SET role='admin' WHERE login='admin-test'").run();
  const users = fixture.prepare('SELECT login,id FROM members').all();
  fixture.close();
  async function assign(login,role,departmentId) {
    const id = users.find(user=>user.login===login).id;
    const response = await request('/users/'+id,{role,departmentId},admin);
    assert.equal(response.status,200);
  }
  const unit = {name:'Wydział Fizyki',budgetCents:125075};
  assert.equal((await request('/departments',unit,a)).status,403);
  const added = await request('/departments',unit,admin);
  assert.equal(added.status,201);
  const newUnit = (await added.json()).departments.find(row=>row.name===unit.name);
  assert.equal(newUnit.budget_cents,125075);
  assert.equal((await request('/departments',unit,admin)).status,409);
  assert.equal((await request('/departments/'+encodeURIComponent(newUnit.id),{budgetCents:-1},admin)).status,400);
  const item = {purpose:'Papier',cents:35000,departmentId:'management',status:'approved'};
  assert.equal((await request('/requests',item,a)).status,403);
  await assign('member1','member','it');
  await assign('member2','member','management');
  await assign('treasurer-test','treasurer','it');
  const created = await request('/requests',item,a);
  assert.equal(created.status,201);
  const own = await created.json();
  assert.equal(own.requests[0].status,'pending');
  assert.equal(own.requests[0].department_id,'it');
  assert.equal(own.department.pending,35000);
  assert.equal(own.department.spent,0);
  assert.equal((await request('/requests',{...item,cents:-1},a)).status,400);
  const other = await (await request('',undefined,b)).json();
  assert.equal(other.requests.length,0);
  assert.equal(other.department.pending,0);
  const path = '/requests/'+own.requests[0].id+'/decision';
  assert.equal((await request(path,{status:'approved'},a)).status,403);
  assert.equal((await request(path,{status:'approved'},treasury)).status,200);
  assert.equal((await request(path,{status:'approved'},treasury)).status,409);
  const next = await (await request('/requests',item,a)).json();
  const reject = '/requests/'+next.requests[0].id+'/decision';
  assert.equal((await request(reject,{status:'rejected'},treasury)).status,400);
  assert.equal((await request(reject,{status:'rejected',reason:'Brak faktury'},treasury)).status,200);
  const snapshot = await (await request('',undefined,treasury)).json();
  assert.equal(snapshot.budgets.length,3);
  assert.equal(snapshot.budgets.find(d=>d.id===newUnit.id).spent,0);
  assert.equal(snapshot.budgets.find(d=>d.id==='it').spent,35000);
  assert.deepEqual(snapshot.history.map(row=>row.status),['rejected','approved']);
  assert.equal(snapshot.history[0].reason,'Brak faktury');
  assert.equal(snapshot.history[0].department_id,'it');
  assert.equal(snapshot.history[0].reviewer,'treasurer-test');
  assert.equal(other.history,undefined);
  const after = await (await request('',undefined,a)).json();
  assert.equal(after.requests[0].reason,'Brak faktury');
  assert.equal(after.department.pending,0);
  assert.equal(after.department.budget_cents-after.department.spent,165000);
  assert.equal((await request('/departments/it',{budgetCents:34999},admin)).status,409);
  await assign('member2','member',newUnit.id);
  const raised = await request('/departments/'+encodeURIComponent(newUnit.id),{budgetCents:250050},admin);
  assert.equal(raised.status,200);
  assert.equal((await (await request('',undefined,b)).json()).department.budget_cents,250050);
  const over = await (await request('/requests',{purpose:'Sprzęt',cents:170000},a)).json();
  assert.equal((await request('/requests/'+over.requests[0].id+'/decision',{status:'approved'},treasury)).status,409);
  assert.equal((await request('/users/'+users[1].id,{role:'treasurer',departmentId:'it'},b)).status,403);
  assert.equal((await request('/logout',{},a)).status,204);
  assert.equal((await request('',undefined,a)).status,401);
  const returned = await account('/login','member1');
  assert.equal((await (await request('',undefined,returned)).json()).requests.length,3);
  console.log('OK: przypisanie wydziału, izolacja, uprawnienia, obie decyzje, saldo i sesje.');
} finally { await new Promise(resolve=>server.close(resolve)); router.closeDatabase(); rmSync(directory,{recursive:true}); }
