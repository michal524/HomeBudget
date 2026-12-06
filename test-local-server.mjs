import assert from 'node:assert/strict';
import { mkdtempSync,mkdirSync,writeFileSync,readFileSync,symlinkSync,existsSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { controller } from './local/manager.mjs';

const home=mkdtempSync(join(tmpdir(),'HomeBudget real app '));
const release='a'.repeat(40)+'-12345678';
const token=randomBytes(32).toString('hex');
const socket=createServer();
await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
const port=socket.address().port;
await new Promise(resolve=>socket.close(resolve));
const manager=controller(home,{port,openBrowser:false});
const origin=manager.url;
async function request(path,input,cookie){
  return fetch(origin+'/api/club'+path,{method:input===undefined?'GET':'POST',headers:{...(input===undefined?{}:{'content-type':'application/json'}),...(cookie?{cookie}:{})},body:input===undefined?undefined:JSON.stringify(input)});
}
try{
  mkdirSync(join(home,'Wersje'));
  symlinkSync(fileURLToPath(new URL('.',import.meta.url)),join(home,'Wersje',release),process.platform==='win32'?'junction':'dir');
  writeFileSync(manager.stateFile,JSON.stringify({active:release,token,previous:null}));
  await manager.run('start');
  const status=await fetch(origin+'/api/local-control/status',{headers:{'X-HomeBudget-Control':token}});
  assert.equal(status.status,200);assert.equal((await status.json()).version,release);
  assert.equal((await fetch(origin+'/api/local-control/status')).status,403);
  assert.equal((await fetch(origin+'/api/local-control/stop',{method:'POST'})).status,403);
  assert.equal((await fetch(origin+'/api/demo')).status,503);
  assert.equal((await fetch(origin+'/')).status,200);
  const credentials={login:'local-admin-test',password:'test-password-12345'};
  const registered=await request('/register',credentials);
  assert.equal(registered.status,200);
  const cookie=registered.headers.get('set-cookie').split(';')[0];
  await manager.run('admin',{login:credentials.login});
  const admin=await request('',undefined,cookie);
  assert.equal((await admin.json()).role,'admin');
  const employee={login:'employee-local',password:'temporary-password-123',role:'member',departmentId:'it'};
  const added=await request('/users',employee,cookie);
  assert.equal(added.status,201);
  const copy=await manager.run('backup');
  const db=new DatabaseSync(join(manager.backups,copy),{readOnly:true});
  try{assert.equal(db.prepare('SELECT role FROM members WHERE login=?').get(employee.login).role,'member');}finally{db.close();}
  await manager.run('stop');
  assert.equal(existsSync(join(home,'server.running')),false);
  await manager.run('start');
  const relogin=await request('/login',credentials);
  assert.equal(relogin.status,200);
  assert.ok((await relogin.json()).users.some(user=>user.login===employee.login));
  await manager.run('stop');
  console.log('OK: właściwy serwer, centralna baza, administrator, konta, kopia i ponowne uruchomienie.');
}catch(error){
  if(existsSync(join(home,'server.log')))console.error(readFileSync(join(home,'server.log'),'utf8'));
  throw error;
}finally{
  try{await manager.run('stop');}catch{}
  rmSync(home,{recursive:true,force:true});
}
