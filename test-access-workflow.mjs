import assert from 'node:assert/strict';
import express from 'express';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {clubRouter} from './club-api.js';
const directory=mkdtempSync(join(tmpdir(),'budget-access-')),path=join(directory,'test.sqlite');process.env.CLUB_DB_PATH=path;
const emails=[];let failMail=false;
const mailer={configured:true,send:async(to,subject,body)=>{emails.push({to,subject,body});if(failMail)throw Error('offline');}};
let server,router;
async function start(){router=clubRouter({mailer});const app=express();app.use('/api/club',router);server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));}
async function stop(){if(server){await new Promise(r=>server.close(r));server=null;router.closeDatabase();}}
async function req(route,body,cookie=''){const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/club'+route,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',cookie},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,cookie:r.headers.get('set-cookie')?.split(';')[0],data:r.status===204?null:await r.json()};}
const pw='Test-password-123';
const register=(login,extra={})=>req('/register',{login,password:pw,...extra});
const get=cookie=>req('',undefined,cookie).then(r=>r.data);
const grant=(cookie,id,grants,expectedRevision=0)=>req('/users/'+id+'/modules',{grants,expectedRevision},cookie);
const change=(cookie,body)=>req('/access-workflow',body,cookie);
const form={first_name:'Anna',last_name:'Testowa',email:'contact@example.test',job_title:'Referent',departmentId:'architecture'};
function dbWrite(fn){const db=new DatabaseSync(path);try{return fn(db);}finally{db.close();}}
try{
 await start();
 const catalog=await req('/registration-departments');assert.equal(catalog.status,200);assert.ok(catalog.data.some(d=>d.id==='architecture'));assert.ok(catalog.data.every(d=>Object.keys(d).sort().join(',')==='id,name'));
 const a=await register('workflow-admin'),m=await register('workflow-manager'),o=await register('other-manager');
 const admin=a.cookie,manager=m.cookie,other=o.cookie;
 dbWrite(db=>{db.prepare("UPDATE members SET role='admin' WHERE id=?").run(a.data.id);});
 for(const [person,dept] of [[m,'architecture'],[o,'it']]){
  assert.equal((await req('/users/'+person.data.id,{role:'manager',departmentId:dept},admin)).status,200);
  assert.equal((await grant(admin,person.data.id,['access-workflow','notifications'])).status,200);
 }
 dbWrite(db=>{const set=db.prepare('INSERT INTO member_mail_security(member_id,email) VALUES(?,?)');for(const [p,email] of [[a,'admin@example.test'],[m,'manager@example.test'],[o,'other@example.test']])set.run(p.data.id,email);});
 assert.equal((await register('invalid-dept',{...form,departmentId:'missing'})).status,400);
 assert.equal((await register('invalid-name',{...form,first_name:''})).status,400);
 const worker=await register('workflow-worker',{...form,role:'admin',modules:['invoices']});assert.equal(worker.status,200,JSON.stringify(worker.data));
 const id=worker.data.id,w=worker.cookie;
 assert.equal(worker.data.role,'member');assert.equal(worker.data.department,null);assert.deepEqual(worker.data.modules.grants,[]);assert.equal(worker.data.accessWorkflow.declaration.id,'architecture');
 assert.equal(worker.data.own.first_name,'Anna');assert.equal(worker.data.ledger,undefined);
 assert.ok(!worker.data.mailSecurity.verified);
 assert.equal((await req('/requests',{purpose:'Brak dostępu',cents:100},w)).status,403);
 assert.ok(emails.some(e=>e.to==='manager@example.test'&&e.subject==='Nowa deklaracja działu'));assert.ok(emails.some(e=>e.to==='admin@example.test'));assert.ok(!emails.some(e=>e.to==='other@example.test'||e.to===form.email));
 assert.ok(emails.every(e=>!e.body.includes(form.email)&&!e.body.includes('workflow-worker')));
 const managerView=await get(manager);assert.ok(managerView.accessWorkflow.people.some(p=>p.id===id&&!p.assigned_department));assert.ok(managerView.notifications.some(n=>n.key==='declaration:'+id));
 assert.ok(!(await get(other)).accessWorkflow.people.some(p=>p.id===id));
 assert.equal((await change(other,{action:'create',targetId:id,grants:['invoices'],reason:'Nie mój dział'})).status,404);
 assert.equal((await change(w,{action:'create',targetId:id,grants:['invoices'],reason:'Sam sobie'})).status,403);
 assert.equal((await change(manager,{action:'create',targetId:id,grants:['access-workflow'],reason:'Podwyższenie roli'})).status,400);
 assert.equal((await change(manager,{action:'create',targetId:id,grants:['invoices'],reason:' '})).status,400);
 const created=await change(manager,{action:'create',targetId:id,grants:['my-expenses','invoices','budget-report','notifications'],reason:'Obsługa wydatków'});assert.equal(created.status,200,JSON.stringify(created.data));
 let r=created.data.accessWorkflow.requests.find(r=>r.target_id===id);
 const rid=r.id;assert.equal(r.status,'draft');assert.equal((await get(w)).accessWorkflow.requests.length,0);
 assert.equal((await change(manager,{action:'create',targetId:id,grants:[],reason:'Duplikat'})).status,409);
 assert.equal((await change(manager,{action:'approve',id:rid,expectedRevision:r.revision,grants:['invoices'],reason:'Brak prawa'})).status,403);
 const submit=async revision=>change(manager,{action:'submit',id:rid,expectedRevision:revision,expectedModuleRevision:(await get(w)).modules.revision,grants:['my-expenses','invoices','budget-report','notifications'],reason:'Obsługa wydatków'});
 let sent=await submit(r.revision);assert.equal(sent.status,200,JSON.stringify(sent.data));r=sent.data.accessWorkflow.requests.find(x=>x.id===rid);assert.equal(r.status,'pending');
 assert.ok(emails.some(e=>e.to==='admin@example.test'&&e.subject==='Nowy wniosek o dostęp'));assert.ok((await get(admin)).notifications.some(n=>n.key==='access:'+rid+':'+r.revision));
 assert.equal((await get(w)).department,null);assert.equal((await get(w)).accessWorkflow.requests[0].status,'pending');
 assert.equal((await change(other,{action:'return',id:rid,expectedRevision:r.revision,reason:'Obcy wniosek'})).status,404);
 assert.ok(!(await get(other)).accessWorkflow.requests.some(x=>x.id===rid));
 assert.equal((await grant(admin,id,['calendar'])).status,200);
 assert.equal((await change(admin,{action:'approve',id:rid,expectedRevision:r.revision,grants:['invoices'],reason:'Stara wersja'})).status,409);
 let returned=await change(admin,{action:'return',id:rid,expectedRevision:r.revision,reason:'Sprawdź aktualne uprawnienia'});assert.equal(returned.status,200);r=returned.data.accessWorkflow.requests.find(x=>x.id===rid);assert.equal(r.status,'returned');
 sent=await submit(r.revision);assert.equal(sent.status,200);r=sent.data.accessWorkflow.requests.find(x=>x.id===rid);
 dbWrite(db=>{db.prepare('INSERT INTO member_mail_security(member_id,email) VALUES(?,?)').run(id,'verified-worker@example.test');db.exec('DELETE FROM access_mail_limits');});
 failMail=true;
 let approved=await change(admin,{action:'approve',id:rid,expectedRevision:r.revision,grants:['my-expenses','budget-report','notifications'],reason:'Faktury nie są potrzebne'});assert.equal(approved.status,200,JSON.stringify(approved.data));assert.ok(approved.data.workflowMail.failed>=1);failMail=false;
 r=approved.data.accessWorkflow.requests.find(x=>x.id===rid);assert.equal(r.status,'approved');assert.ok(r.proposed.includes('invoices'));assert.ok(!r.approved.includes('invoices'));
 const enabled=await get(w);assert.equal(enabled.department.id,'architecture');assert.equal(enabled.permissions.budgets,'department');assert.equal(enabled.ledger,undefined);assert.ok(enabled.modules.grants.includes('my-expenses'));assert.ok(enabled.notifications.some(n=>n.key==='access:'+rid+':'+r.revision));
 assert.equal((await req('/requests',{purpose:'Zachowaj wydatek',cents:100},w)).status,201);
 assert.ok(emails.some(e=>e.to==='verified-worker@example.test'&&e.subject==='Decyzja o dostępie'));assert.ok(!emails.some(e=>e.to==='other@example.test'));
 assert.equal((await change(admin,{action:'approve',id:rid,expectedRevision:r.revision,grants:[],reason:'Powtórka'})).status,409);
 assert.ok(r.history.length>=5);assert.ok(approved.data.audit.some(x=>x.action==='access_approve'));assert.ok(approved.data.audit.some(x=>x.action==='modules_changed'));
 const revoke=await change(manager,{action:'create',targetId:id,grants:[],reason:'Odebranie dostępu'});let rr=revoke.data.accessWorkflow.requests.find(x=>x.target_id===id&&x.status==='draft');
 const sendRevoke=await change(manager,{action:'submit',id:rr.id,expectedRevision:rr.revision,expectedModuleRevision:enabled.modules.revision,grants:[],reason:'Odebranie dostępu'});assert.equal(sendRevoke.status,200);rr=sendRevoke.data.accessWorkflow.requests.find(x=>x.id===rr.id);
 const decision=await change(admin,{action:'approve',id:rr.id,expectedRevision:rr.revision,grants:[],reason:'Zatwierdzam odebranie'});assert.equal(decision.status,200);
 assert.deepEqual((await get(w)).modules.grants,[]);assert.equal((await req('/requests',{purpose:'Zablokowany',cents:100},w)).status,403);
 dbWrite(db=>{assert.equal(db.prepare('SELECT COUNT(*) n FROM expenses WHERE member_id=?').get(id).n,1);assert.throws(()=>db.prepare('DELETE FROM access_request_events WHERE request_id=?').run(rid));});
 await stop();await start();assert.equal((await get(w)).accessWorkflow.requests.length,2);assert.deepEqual((await get(w)).modules.grants,[]);
 const newDraft=await change(manager,{action:'create',targetId:id,grants:['calendar'],reason:'Wznowienie'});rr=newDraft.data.accessWorkflow.requests.find(x=>x.status==='draft');assert.ok(rr);
 const denied=await change(admin,{action:'reject',id:rr.id,expectedRevision:rr.revision,reason:'Brak podstaw'});assert.equal(denied.status,200);assert.deepEqual((await get(w)).modules.grants,[]);
 console.log('OK: rejestracja i deklaracja, izolacja działów, wniosek i rewizje, zwrot, modyfikacja, odmowa i odebranie, historia, e-mail i awaria, trwałość danych.');
}finally{await stop();rmSync(directory,{recursive:true,force:true});}
