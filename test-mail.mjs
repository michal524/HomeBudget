import assert from 'node:assert/strict';
import express from 'express';
import {clubRouter} from './club-api.js';
import {smtpConfig,smtpMessage,sendGmail,emailAddress} from './mail/gmail.js';
import {createMailSecurity} from './database/mail-security.js';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EventEmitter} from 'node:events';
import {spawnSync} from 'node:child_process';
const dir=mkdtempSync(join(tmpdir(),'budget-mail-test-'));
const path=join(dir,'mail.sqlite');
const configFile=join(dir,'Poczta.json');
let server,router;
const mailer={configured:true,fail:false,messages:[],async send(to,subject,body){if(this.fail)throw Error('offline');this.messages.push({to,subject,body});}};
async function start(){
 process.env.CLUB_DB_PATH=path;
 router=clubRouter({mailer});const app=express();app.use('/api/club',router);
 server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
}
async function stop(){if(server){await new Promise(r=>server.close(r));server=null;router.closeDatabase();router=null;}}
async function req(route,body,cookie=''){const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/club'+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',cookie},body:body?JSON.stringify(body):undefined});return {status:r.status,cookie:r.headers.get('set-cookie')?.split(';')[0],data:r.status===204?null:await r.json()};}
const code=()=>mailer.messages.at(-1).body.match(/Kod: (\d{8})/)[1];
const password='Test-password-123',login='mail-test',email='recipient@example.test';
function dbWork(fn){const db=new DatabaseSync(path);try{return fn(db);}finally{db.close();}}
function clearCooldown(){dbWork(db=>db.exec('DELETE FROM mail_cooldowns'));}
try{
 writeFileSync(configFile,JSON.stringify({user:'system@gmail.com',appPassword:'abcd efgh ijkl mnop'}));
 assert.deepEqual(smtpConfig(configFile),{user:'system@gmail.com',pass:'abcdefghijklmnop'});
 assert.equal(smtpConfig(join(dir,'missing.json')),null);
 assert.equal(emailAddress('A@EXAMPLE.TEST'),'a@example.test');
 assert.equal(emailAddress('x@example.test\r\nBcc: other@example.test'),null);
 assert.throws(()=>smtpMessage('system@gmail.com','x@example.test\r\n','test','body'));
 const wire=smtpMessage('system@gmail.com',email,'Test','Zażółć');
 assert.ok(wire.includes(Buffer.from('Zażółć').toString('base64')));
 // Test actual SMTP dialogue with a simulated, fragmented TLS socket.
 const writes=[];
 class Socket extends EventEmitter{
  constructor(authorized=true){super();this.authorized=authorized;queueMicrotask(()=>this.emit('data',Buffer.from('220 smtp ready\r\n')));}
  write(s){writes.push(s);let r=s.startsWith('EHLO')?'250-smtp.gmail.com\r\n250 AUTH PLAIN\r\n':s.startsWith('AUTH')?'235 authenticated\r\n':s.startsWith('DATA')?'354 continue\r\n':'250 accepted\r\n';queueMicrotask(()=>{this.emit('data',Buffer.from(r.slice(0,7)));this.emit('data',Buffer.from(r.slice(7)));});}
  end(){}destroy(){}
 }
 await sendGmail(smtpConfig(configFile),email,'Test','Kod: 12345678',{dial:options=>{assert.equal(options.host,'smtp.gmail.com');assert.equal(options.port,465);assert.equal(options.rejectUnauthorized,true);return new Socket();}});
 assert.ok(writes[1].startsWith('AUTH PLAIN '));assert.ok(writes[3].includes(email));assert.ok(writes[5].includes('Content-Transfer-Encoding: base64'));
 await assert.rejects(sendGmail(smtpConfig(configFile),email,'Test','body',{dial:()=>new Socket(false)}),/TLS/);
 await start();
 let registered=await req('/register',{login,password}),other=await req('/register',{login:'mail-other',password});
 assert.equal(registered.status,200);assert.equal(other.status,200);const id=registered.data.id;
 let cookie=registered.cookie;
 assert.equal(registered.data.mailSecurity.verified,false);assert.equal(registered.data.mailSecurity.loginCodes,false);
 assert.equal((await req('/mail/start',{purpose:'verify',email,currentPassword:password})).status,401);
 assert.equal((await req('/mail/start',{purpose:'verify',email,currentPassword:'wrong-pass'},cookie)).status,403);
 let begin=await req('/mail/start',{purpose:'verify',email,currentPassword:password},cookie);
 assert.equal(begin.status,200);assert.equal(mailer.messages.at(-1).to,email);
 let verifyCode=code();assert.ok(!JSON.stringify(begin.data).includes(verifyCode));
 assert.equal((await req('/mail/finish',{purpose:'verify',challenge:begin.data.challenge,code:verifyCode},other.cookie)).status,400);
 let wrong=verifyCode==='00000000'?'11111111':'00000000';
 assert.equal((await req('/mail/finish',{purpose:'verify',challenge:begin.data.challenge,code:wrong},cookie)).status,400);
 let verified=await req('/mail/finish',{purpose:'verify',challenge:begin.data.challenge,code:verifyCode},cookie);
 assert.equal(verified.status,200);assert.equal(verified.data.data.mailSecurity.email,email);
 assert.equal((await req('/mail/finish',{purpose:'verify',challenge:begin.data.challenge,code:verifyCode},cookie)).status,400);
 assert.equal((await req('/profile',{first_name:'Test',last_name:'User',email:'changed@example.test',phone:''},cookie)).data.mailSecurity.email,email);
 assert.equal((await req('/mail/start',{purpose:'verify',email,currentPassword:password},other.cookie)).status,400);
 let enable=await req('/mail/start',{purpose:'enable',currentPassword:password},cookie);
 assert.equal(enable.status,200);
 let enabled=await req('/mail/finish',{purpose:'enable',challenge:enable.data.challenge,code:code()},cookie);
 assert.equal(enabled.status,200);let recovery=enabled.data.recoveryCodes;
 assert.equal(recovery.length,8);assert.equal(new Set(recovery).size,8);
 assert.ok(recovery.every(c=>/^[a-f0-9]{32}$/.test(c)));
 assert.ok(!JSON.stringify(await req('',undefined,cookie)).includes(recovery[0]));
 assert.equal((await req('/logout',{},cookie)).status,204);
 let challenge=await req('/login',{login,password});
 assert.equal(challenge.status,200);assert.equal(challenge.data.mailChallenge,true);assert.ok(!challenge.cookie||challenge.cookie==='club_session=');
 assert.equal((await req('')).status,401);
 assert.equal((await req('/login-code',{challenge:challenge.data.challenge,code:wrong,recovery:false})).status,401);
 let logged=await req('/login-code',{challenge:challenge.data.challenge,code:code(),recovery:false});
 assert.equal(logged.status,200);cookie=logged.cookie;
 assert.equal((await req('/login-code',{challenge:challenge.data.challenge,code:code(),recovery:false})).status,401);
 assert.equal((await req('/mail/start',{purpose:'verify',email:'new@example.test',currentPassword:password},cookie)).status,400);
 // Restart resets IP throttle; persistent security survives, pending challenges do not.
 await stop();await start();clearCooldown();
 assert.equal((await req('',undefined,cookie)).data.mailSecurity.loginCodes,true);
 const unknown=await req('/email-reset',{login:'unknown',email});
 const count=mailer.messages.length;
 const reset=await req('/email-reset',{login,email});
 assert.equal(reset.status,202);assert.deepEqual(reset.data,unknown.data);
 for(let i=0;i<30&&mailer.messages.length===count;i++)await new Promise(r=>setTimeout(r,10));
 assert.equal(mailer.messages.length,count+1);
 const token=mailer.messages.at(-1).body.match(/[a-f0-9]{64}/)[0];
 assert.ok(!JSON.stringify(reset.data).includes(token));
 assert.equal((await req('/reset-password',{token,password:'New-password-456'})).status,204);
 assert.equal((await req('/reset-password',{token,password:'New-password-456'})).status,400);
 assert.equal((await req('',undefined,cookie)).status,401);
 mailer.fail=true;
 let offline=await req('/login',{login,password:'New-password-456'});
 assert.equal(offline.data.mailChallenge,true);assert.equal(offline.data.sent,false);
 let recovered=await req('/login-code',{challenge:offline.data.challenge,code:recovery[0],recovery:true});
 assert.equal(recovered.status,200);assert.equal(recovered.data.mailSecurity.loginCodes,true);assert.equal(recovered.data.mailSecurity.recoveryCount,7);
 clearCooldown();offline=await req('/login',{login,password:'New-password-456'});
 assert.equal((await req('/login-code',{challenge:offline.data.challenge,code:recovery[0],recovery:true})).status,401);
 let recoveredAgain=await req('/login-code',{challenge:offline.data.challenge,code:recovery[1],recovery:true});
 assert.equal(recoveredAgain.status,200);
 // Per-challenge attempt limit persists even when a new browser retries.
 dbWork(db=>{
  const service=createMailSecurity(db,mailer);db.exec('DELETE FROM mail_cooldowns');
  const ch=service.loginStart(id);
  for(let i=0;i<5;i++)assert.equal(service.loginFinish(ch.challenge,'00000000',false),null);
  assert.equal(service.loginFinish(ch.challenge,ch.code,false),null);
  db.exec('DELETE FROM mail_cooldowns');
  const expired=service.loginStart(id);db.prepare('UPDATE mail_challenges SET expires=0 WHERE member_id=?').run(id);
  assert.equal(service.loginFinish(expired.challenge,expired.code,false),null);
  assert.ok(!JSON.stringify(db.prepare('SELECT * FROM mail_recovery_codes').all()).includes(recovery[2]));
 });
 await stop();
 const recover=spawnSync(process.execPath,['local/recover-mail.mjs',login],{encoding:'utf8',env:{...process.env,HOMEBUDGET_OWNER_RECOVERY:'confirmed',CLUB_DB_PATH:path}});
 assert.equal(recover.status,0,recover.stderr);
 dbWork(db=>{
  assert.equal(db.prepare('SELECT COUNT(*) n FROM member_mail_security WHERE member_id=?').get(id).n,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM sessions WHERE member_id=?').get(id).n,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM mail_recovery_codes WHERE member_id=?').get(id).n,0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM admin_audit WHERE action=? AND target_id=?').get('mail_owner_recovery',id).n,1);
  assert.ok(db.prepare('SELECT id FROM members WHERE login=?').get('mail-other'));
 });
 await start();
 assert.equal((await req('/login',{login,password:'New-password-456'})).data.mailSecurity.loginCodes,false);
 console.log('OK: SMTP (symulacja), weryfikacja adresu, jednorazowe kody, reset, awaryjne logowanie i lokalne odzyskanie.');
}finally{await stop();rmSync(dir,{recursive:true,force:true});}
