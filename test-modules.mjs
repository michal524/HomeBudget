
import assert from 'node:assert/strict';
import express from 'express';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {clubRouter} from './club-api.js';
import {installModules,moduleKeys,moduleState} from './database/modules.js';
const directory=mkdtempSync(join(tmpdir(),'budget-modules-'));
const path=join(directory,'test.sqlite');process.env.CLUB_DB_PATH=path;
const old=new DatabaseSync(':memory:');
try{
 old.exec("CREATE TABLE members(id TEXT PRIMARY KEY);INSERT INTO members VALUES('old');");
 const get=(q,p)=>old.prepare(q).get(...p),rows=(q,p)=>old.prepare(q).all(...p),run=(q,p)=>old.prepare(q).run(...p);
 assert.equal(installModules(get,run,q=>old.exec(q)),true);
 assert.deepEqual(new Set(moduleState(get,rows,'old','member').grants),new Set(moduleKeys));
 old.exec("INSERT INTO members VALUES('new')");
 assert.deepEqual(moduleState(get,rows,'new','member'),{grants:[],reviewed:false,revision:0});
 assert.equal(installModules(get,run,q=>old.exec(q)),false);
 assert.deepEqual(moduleState(get,rows,'new','member').grants,[]);
}finally{old.close();}
let server,router;
async function start(){router=clubRouter({mailer:{configured:false}});const app=express();app.use('/api/club',router);server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));}
async function stop(){if(server){await new Promise(r=>server.close(r));server=null;router.closeDatabase();}}
async function req(route,body,cookie=''){const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/club'+route,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',cookie},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,cookie:r.headers.get('set-cookie')?.split(';')[0],data:r.status===204?null:await r.json()};}
const pw='Test-password-123';
const get=cookie=>req('',undefined,cookie).then(r=>r.data);
try{
 await start();
 const admin=await req('/register',{login:'admin-modules',password:pw});
 const member=await req('/register',{login:'member-modules',password:pw,role:'admin',modules:moduleKeys});
 const treasury=await req('/register',{login:'treasury-modules',password:pw});
 const id=member.data.id,tid=treasury.data.id;
 const db=new DatabaseSync(path);db.prepare("UPDATE members SET role='admin' WHERE id=?").run(admin.data.id);db.close();
 assert.deepEqual(member.data.modules.grants,[]);assert.equal(member.data.role,'member');
 const a=admin.cookie,m=member.cookie,t=treasury.cookie;
 const grant=(id,grants,expectedRevision)=>req('/users/'+id+'/modules',{grants,expectedRevision},a);
 assert.ok((await get(a)).notifications.some(n=>n.key==='new-account:'+id));
 assert.equal((await req('/users/'+id,{role:'member',departmentId:'it'},a)).status,200);
 assert.equal((await req('/users/'+tid,{role:'treasurer',departmentId:'it'},a)).status,200);
 const hidden=await get(m);assert.deepEqual(hidden.department,{id:'it',name:'Wydział Informatyki'});
 for(const key of ['ledger','analytics','budgets','history','categoryTotals','archives','dashboard','period','queue'])assert.equal(hidden[key],undefined,key);
 for(const key of ['requests','events','notifications','corrections','categories','legacy'])assert.deepEqual(hidden[key],[],key);
 assert.equal((await req('/requests',{purpose:'Blocked',cents:100},m)).status,403);
 assert.equal((await req('/CALENDAR/',{action:'create'},m)).status,403);
 assert.equal((await req('/notifications/read',{key:'all'},m)).status,403);
 assert.equal((await req('/users/'+id+'/modules',{grants:moduleKeys,expectedRevision:0},m)).status,403);
 assert.equal((await grant(id,['future-module'],0)).status,400);
 assert.equal((await grant(id,['calendar','calendar'],0)).status,400);
 assert.equal((await grant(admin.data.id,[],0)).status,400);
 assert.equal((await grant(id,['my-expenses'],0)).status,200);
 assert.equal((await grant(id,['calendar'],0)).status,409);
 assert.ok(!(await get(a)).notifications.some(n=>n.key==='new-account:'+id));
 const created=await req('/requests',{purpose:'Modularny wydatek',cents:10000},m);assert.equal(created.status,201);
 const eid=created.data.requests[0].id;
 const doc=await req('/requests/'+eid+'/documents',{kind:'quote',name:'oferta.png',mime:'image/png',content:'iVBORw0KGgo='},m);
 assert.equal(doc.status,201);
 const did=doc.data.requests[0].documentState.documents[0].id;
 assert.equal((await req('/documents/'+did,undefined,m)).status,200);
 assert.equal((await req('/requests/'+eid+'/decision',{status:'approved'},t)).status,403);
 assert.equal((await grant(tid,['decision-queue','invoices','suppliers','calendar','notifications','analytics','category-report','decision-history','corrections'],0)).status,200);
 assert.equal((await req('/requests/'+eid+'/decision',{status:'approved'},t)).status,200);
 assert.equal((await req('/invoices',{action:'supplier_create',name:'Test Dostawca',nip:'',address:'',email:'',phone:''},t)).status,201);
 const supplier=(await get(t)).ledger.suppliers.find(s=>s.name==='Test Dostawca');
 const today=(await get(t)).calendarToday;
 const inv=await req('/invoices',{action:'invoice_create',expenseId:eid,supplierId:supplier.id,number:'TEST-1',issuedDate:today,dueDate:today,cents:10000},t);
 assert.equal(inv.status,201,JSON.stringify(inv.data));
 assert.ok((await get(t)).ledger.invoices.length===1);
 assert.equal((await grant(tid,['analytics','calendar','notifications','suppliers'],1)).status,200);
 const revoked=await get(t);
 assert.deepEqual(revoked.ledger.invoices,[]);assert.deepEqual(revoked.ledger.payments,[]);
 assert.equal(revoked.analytics.invoiceRows,undefined);
 assert.ok(!revoked.events.some(e=>e.source==='invoice'));assert.ok(!revoked.notifications.some(n=>n.type==='invoice'));
 assert.equal((await req('/invoices',{action:'payment_add'},t)).status,403);
 assert.equal((await req('/documents/'+did,undefined,t)).status,404);
 assert.equal((await grant(id,['invoices'],1)).status,200);
 const limited=await get(m);assert.equal(limited.ledger.invoices.length,1);assert.deepEqual(limited.requests,[]);
 assert.equal(limited.ledger.suppliers,undefined);assert.equal((await req('/documents/'+did,undefined,m)).status,404);
 assert.equal((await req('/requests',{purpose:'Blocked again',cents:100},m)).status,403);
 assert.equal((await grant(id,[],2)).status,200);
 assert.equal((await get(m)).ledger,undefined);
 assert.ok((await get(a)).audit.some(r=>r.action==='modules_changed'&&JSON.parse(r.details).removed.includes('invoices')));
 await stop();await start();
 assert.deepEqual((await get(m)).modules,{grants:[],reviewed:true,revision:3});
 assert.equal((await grant(id,['my-expenses'],3)).status,200);
 assert.equal((await get(m)).requests[0].id,eid);
 console.log('OK: migracja, domyślna blokada, przydział/odwołanie, role, wycieki przez faktury/raporty/kalendarz, pliki, audyt i trwałość.');
}finally{await stop();rmSync(directory,{recursive:true,force:true});}
