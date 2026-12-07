import {connect} from 'node:tls';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {dirname, isAbsolute, join} from 'node:path';

// Deliberately narrow SMTP client: one recipient, plain text, fixed Gmail host,
// implicit TLS, no attachments, no arbitrary headers, no TLS downgrade.
export function emailAddress(value){
 if(typeof value!=='string')return null;
 const s=value.trim().toLowerCase();
 return s.length<=254&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(s)&&s.split('@')[0].length<=64&&!s.split('@')[0].startsWith('.')&&!s.split('@')[0].endsWith('.')&&!s.includes('..')?s:null;
}
// The managed server marker lives in the stable installation directory, not
// in a versioned checkout. Older controllers may omit the SMTP variable.
export function mailConfigPath(env=process.env){
 const marker=env.HOMEBUDGET_RUNNING_FILE;
 if(/^[a-f0-9]{64}$/.test(env.HOMEBUDGET_LOCAL_TOKEN||'')&&marker&&isAbsolute(marker))
  return join(dirname(marker),'Poczta.json');
 return env.HOMEBUDGET_MAIL_CONFIG;
}
export function smtpConfig(path=mailConfigPath()){
 if(!path)return null;
 try{
  const c=JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
  const user=emailAddress(c.user),pass=typeof c.appPassword==='string'?c.appPassword.replace(/\s/g,''):'';
  return user&&user.endsWith('@gmail.com')&&/^[a-zA-Z0-9]{16}$/.test(pass)?{user,pass}:null;
 }catch{return null;}
}
const encoded=s=>'=?UTF-8?B?'+Buffer.from(s).toString('base64')+'?=';
export function smtpMessage(from,to,subject,body){
 if(!from||!to||emailAddress(from)!==from||emailAddress(to)!==to||typeof subject!=='string'||/[\r\n]/.test(subject)||Buffer.byteLength(subject)>120||typeof body!=='string'||Buffer.byteLength(body)>4000)throw Error('Nieprawidłowa wiadomość.');
 const lines=Buffer.from(body,'utf8').toString('base64').match(/.{1,76}/g)||[];
 return ['From: '+encoded('Budżet Twojej Organizacji')+' <'+from+'>','To: <'+to+'>','Subject: '+encoded(subject),'Date: '+new Date().toUTCString(),'Message-ID: <'+randomUUID()+'@gmail.com>','MIME-Version: 1.0','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',...lines,'','.',''].join('\r\n');
}
export async function sendGmail(config,to,subject,body,{dial=connect}={}){
 if(!config?.user||!config.pass||!emailAddress(to)||emailAddress(to)!==to||emailAddress(config.user)!==config.user)throw Error('Nieprawidłowa konfiguracja SMTP.');
 const message=smtpMessage(config.user,to,subject,body);
 const socket=dial({host:'smtp.gmail.com',port:465,servername:'smtp.gmail.com',minVersion:'TLSv1.2',rejectUnauthorized:true});
 let pending='',lines=[],queue=[],waiting=null,failed=null;
 const fail=()=>{failed=new Error('Nie udało się wysłać wiadomości SMTP.');if(waiting){waiting.reject(failed);waiting=null;}};
 socket.on('error',fail);socket.on('close',fail);
 socket.on('data',data=>{
  if(failed)return;
  pending+=data.toString('utf8');
  if(pending.length>32768){fail();socket.destroy();return;}
  let end;
  while((end=pending.indexOf('\r\n'))>=0){
   const line=pending.slice(0,end);pending=pending.slice(end+2);
   if(!/^\d{3}[ -]/.test(line)||lines.length>=100){fail();socket.destroy();return;}
   lines.push(line);
   if(line[3]===' '){
    const code=Number(line.slice(0,3));
    if(lines.some(l=>Number(l.slice(0,3))!==code)){fail();socket.destroy();return;}
    const reply={code,lines};lines=[];
    if(waiting){const w=waiting;waiting=null;w.resolve(reply);}
    else if(queue.length<4)queue.push(reply);else{fail();socket.destroy();return;}
   }
  }
 });
 const timer=setTimeout(()=>{fail();socket.destroy();},15000);
 function reply(){if(failed)return Promise.reject(failed);if(queue.length)return Promise.resolve(queue.shift());return new Promise((resolve,reject)=>{waiting={resolve,reject};});}
 async function expect(codes,command){if(command!==undefined)socket.write(command);const r=await reply();if(!codes.includes(r.code))throw Error('SMTP odrzucił operację.');return r;}
 try{
  await expect([220]);
  if(!socket.authorized)throw Error('Niezweryfikowane połączenie TLS.');
  await expect([250],'EHLO localhost\r\n');
  await expect([235],'AUTH PLAIN '+Buffer.from('\0'+config.user+'\0'+config.pass).toString('base64')+'\r\n');
  await expect([250],'MAIL FROM:<'+config.user+'>\r\n');
  await expect([250,251],'RCPT TO:<'+to+'>\r\n');
  await expect([354],'DATA\r\n');
  await expect([250],message);
  socket.end('QUIT\r\n');
 }finally{clearTimeout(timer);socket.destroy();}
}
export function gmailMailer(){
 const config=smtpConfig();
 return {configured:Boolean(config),send:async(to,subject,body)=>{
  if(!config)throw Error('Poczta nie jest skonfigurowana.');
  await sendGmail(config,to,subject,body);
 }};
}
