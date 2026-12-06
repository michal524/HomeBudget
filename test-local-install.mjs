import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { controller, snapshotDb, checkDb, operationLock } from './local/manager.mjs';

const root=mkdtempSync(join(tmpdir(),'HomeBudget local test '));
const repo=join(root,'upstream'),home=join(root,'installation');
const run=(cmd,args,options={})=>{
  const r=spawnSync(cmd,args,{cwd:repo,stdio:'inherit',...options});
  assert.equal(r.status,0,cmd+' failed');
};
const socket=createServer();
await new Promise(resolve=>socket.listen(0,'127.0.0.1',resolve));
const port=socket.address().port;
await new Promise(resolve=>socket.close(resolve));
const manager=controller(home,{remote:repo,port,openBrowser:false});
function state(){return JSON.parse(readFileSync(manager.stateFile,'utf8'));}
function value(){const db=new DatabaseSync(manager.dbPath,{readOnly:true});try{return db.prepare('SELECT value FROM items WHERE id=1').get().value;}finally{db.close();}}
function setValue(value){const db=new DatabaseSync(manager.dbPath);try{db.prepare('UPDATE items SET value=? WHERE id=1').run(value);}finally{db.close();}}
function commit(text){run('git',['add','.']);run('git',['commit','-m',text]);}
const fixture=`
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { writeFileSync, rmSync } from 'node:fs';
const marker=process.env.HOMEBUDGET_RUNNING_FILE;
writeFileSync(marker,String(process.pid),{flag:'wx'});
process.on('exit',()=>rmSync(marker,{force:true}));
const db=new DatabaseSync(process.env.CLUB_DB_PATH);
db.exec("CREATE TABLE IF NOT EXISTS items(id INTEGER PRIMARY KEY,value TEXT); INSERT OR IGNORE INTO items VALUES(1,'initial')");
const server=http.createServer((req,res)=>{
 if(req.headers['x-homebudget-control']!==process.env.HOMEBUDGET_LOCAL_TOKEN){res.writeHead(403).end();return;}
 if(req.url.endsWith('/status')){res.setHeader('content-type','application/json');res.end(JSON.stringify({ready:true,version:process.env.HOMEBUDGET_RELEASE}));return;}
 if(req.url.endsWith('/stop')){res.writeHead(204,{'Connection':'close'}).end();server.close(()=>db.close());return;}
 res.writeHead(404).end();
});
server.listen(Number(process.env.PORT),'127.0.0.1');
`;
try{
  mkdirSync(repo);mkdirSync(join(repo,'local'));
  run('git',['init','-b','main']);
  run('git',['config','user.email','test@example.invalid']);
  run('git',['config','user.name','Local install test']);
  writeFileSync(join(repo,'package.json'),'{"name":"fixture","version":"1.0.0","type":"module","private":true}');
  writeFileSync(join(repo,'package-lock.json'),'{"name":"fixture","version":"1.0.0","lockfileVersion":3,"requires":true,"packages":{"":{"name":"fixture","version":"1.0.0"}}}');
  writeFileSync(join(repo,'server.js'),fixture);
  writeFileSync(join(repo,'test-club.js'),'console.log("fixture test");');
  copyFileSync(new URL('./local/manager.mjs',import.meta.url),join(repo,'local','manager.mjs'));
  for(const name of ['Instaluj.bat','Uruchom.bat','Zatrzymaj.bat','Aktualizuj.bat','Kopia_zapasowa.bat','Przywroc_kopie.bat','Cofnij_aktualizacje.bat','Pierwszy_admin.bat','Informacje.bat'])copyFileSync(new URL('./'+name,import.meta.url),join(repo,name));
  commit('initial');
  await manager.run('install');
  const first=state().active;
  const lockDb=join(home,'.operation-lock.sqlite');
  const releaseLock=operationLock(lockDb);
  try{await assert.rejects(manager.run('info'),/Inna operacja/);}finally{releaseLock();}
  await manager.run('info');
  // A process ending while holding a transaction must not leave a stale lock.
  const crash=spawnSync(process.execPath,['--input-type=module','-e',"import {DatabaseSync} from 'node:sqlite';const db=new DatabaseSync(process.argv[1]);db.exec('BEGIN IMMEDIATE');process.exit(17)",lockDb]);
  assert.equal(crash.status,17);
  await manager.run('info');
  mkdirSync(join(home,'.operation-lock'));
  await assert.rejects(manager.run('info'),/blokadę starego aktualizatora/);
  assert.ok(existsSync(join(home,'.operation-lock')));
  rmSync(join(home,'.operation-lock'),{recursive:true});
  await manager.run('refresh-controller');
  assert.equal(state().active,first);
  assert.equal(value(),'initial');
  assert.equal((await fetch(manager.url+'/api/local-control/status')).status,403);
  setValue('before update');
  const manual=await manager.run('backup');checkDb(join(manager.backups,manual));
  await manager.run('update');assert.equal(state().active,first);
  writeFileSync(join(repo,'server.js'),fixture+'\n// revision two');
  commit('second');
  await manager.run('update');
  const second=state().active;
  assert.notEqual(first,second);
  assert.equal(state().previous.release,first);
  assert.equal(readFileSync(join(home,'local','manager.mjs'),'utf8'),readFileSync(join(repo,'local','manager.mjs'),'utf8'));
  assert.equal(value(),'before update');
  setValue('after update');
  await manager.run('rollback',{confirm:async()=>true});
  assert.equal(state().active,first);
  assert.equal(value(),'before update');
  // Simulate a candidate that opens/mutates the DB then fails before listening.
  writeFileSync(join(repo,'server.js'),"import {DatabaseSync} from 'node:sqlite';const db=new DatabaseSync(process.env.CLUB_DB_PATH);db.exec(\"UPDATE items SET value='broken'\");db.close();process.exit(1);");
  commit('broken');
  await assert.rejects(manager.run('update'),/Przywrócono poprzednią wersję/);
  assert.equal(state().active,first);
  assert.equal(value(),'before update');
  setValue('after failure');
  const choices=readdirSync(manager.backups).filter(name=>name.endsWith('.sqlite')).sort().reverse();
  await manager.run('restore',{choose:async()=>String(choices.indexOf(manual)+1),confirm:async()=>true});
  assert.equal(value(),'before update');
  await manager.run('stop');
  assert.equal(existsSync(join(home,'server.running')),false);
  await manager.run('start');
  assert.equal(value(),'before update');
  await manager.run('stop');
  console.log('OK: instalacja, kopia SQLite, aktualizacja, rollback i nieudany start.');
}finally{
  if(existsSync(manager.stateFile))try{await manager.run('stop');}catch{}
  rmSync(root,{recursive:true,force:true});
}
