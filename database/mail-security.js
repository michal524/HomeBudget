import {randomBytes,randomInt,createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {emailAddress} from '../mail/gmail.js';
export const mailSchema=`CREATE TABLE IF NOT EXISTS member_mail_security(
 member_id TEXT PRIMARY KEY REFERENCES members(id),
 email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 login_codes INTEGER NOT NULL DEFAULT 0 CHECK(login_codes IN(0,1)),
 verified_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) STRICT;
CREATE TABLE IF NOT EXISTS mail_challenges(
 digest TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id),
 purpose TEXT NOT NULL CHECK(purpose IN('verify','enable','disable','login')),
 email TEXT NOT NULL, code_hash TEXT NOT NULL, password_tag TEXT NOT NULL, session_tag TEXT NOT NULL,
 expires INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
 UNIQUE(member_id,purpose)
) STRICT;
CREATE TABLE IF NOT EXISTS mail_cooldowns(
 member_id TEXT NOT NULL REFERENCES members(id), purpose TEXT NOT NULL,
 next_at INTEGER NOT NULL, PRIMARY KEY(member_id,purpose)
) STRICT;
CREATE TABLE IF NOT EXISTS mail_recovery_codes(
 digest TEXT PRIMARY KEY,member_id TEXT NOT NULL REFERENCES members(id)
) STRICT;
`;
// Short codes are protected by a process-local HMAC key; after a server restart
// outstanding mail challenges expire. Recovery codes have 128 bits of entropy.
const key=randomBytes(32);
export const hashToken=s=>createHash('sha256').update(s).digest('hex');
const codeHash=(id,code)=>createHmac('sha256',key).update(id+':'+code).digest('hex');
const opaque=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const error=(message,status=400)=>Object.assign(new Error(message),{status});
export function createMailSecurity(db,mailer){
 const get=(q,...p)=>db.prepare(q).get(...p),run=(q,...p)=>db.prepare(q).run(...p);
 const account=id=>get('SELECT * FROM member_mail_security WHERE member_id=?',id);
 const blocked=id=>Boolean(get('SELECT blocked FROM account_state WHERE member_id=?',id)?.blocked);
 const passwordTag=id=>hashToken(get('SELECT password_hash FROM members WHERE id=?',id)?.password_hash||'');
 const invalidate=id=>run('DELETE FROM mail_challenges WHERE member_id=?',id);
 function status(id){const a=account(id);return {configured:mailer.configured,email:a?.email||'',verified:Boolean(a),loginCodes:Boolean(a?.login_codes),recoveryCount:get('SELECT COUNT(*) n FROM mail_recovery_codes WHERE member_id=?',id).n};}
 function cooldown(id,purpose,now=Date.now()){
  const row=get('SELECT next_at FROM mail_cooldowns WHERE member_id=? AND purpose=?',id,purpose);
  if(row?.next_at>now)throw error('Odczekaj minutę przed ponowną próbą.',429);
  run('INSERT INTO mail_cooldowns VALUES(?,?,?) ON CONFLICT(member_id,purpose) DO UPDATE SET next_at=excluded.next_at',id,purpose,now+60000);
 }
 function issue(id,purpose,email,sessionTag=''){
  const now=Date.now();cooldown(id,purpose,now);
  const challenge=randomBytes(32).toString('hex'),code=String(randomInt(10000000,100000000));
  const tag=hashToken(challenge);
  run('DELETE FROM mail_challenges WHERE expires<=? OR (member_id=? AND purpose=?)',now,id,purpose);
  run('INSERT INTO mail_challenges(digest,member_id,purpose,email,code_hash,password_tag,session_tag,expires) VALUES(?,?,?,?,?,?,?,?)',tag,id,purpose,email,codeHash(tag,code),passwordTag(id),sessionTag,now+5*60*1000);
  return {challenge,code};
 }
 function prepare(id,purpose,email,sessionTag){
  const a=account(id);
  if(!mailer.configured)throw error('Poczta nie jest skonfigurowana.',503);
  if(purpose==='verify'){
   email=emailAddress(email);
   if(!email)throw error('Podaj poprawny adres e-mail.');
   if(a?.login_codes)throw error('Najpierw wyłącz dodatkową weryfikację, używając dotychczasowego adresu.');
   if(get('SELECT member_id FROM member_mail_security WHERE email=? AND member_id<>?',email,id))throw error('Nie można użyć tego adresu.');
  }else if(['enable','disable'].includes(purpose)){
   if(!a||Boolean(a.login_codes)===(purpose==='enable'))throw error('Najpierw zweryfikuj adres lub sprawdź ustawienia.');
   email=a.email;
  }else throw error('Nieprawidłowa operacja.');
  return {...issue(id,purpose,email,sessionTag),email};
 }
 function challengeRow(challenge,purpose,sessionTag=''){
  if(!opaque(challenge))return null;
  const r=get('SELECT * FROM mail_challenges WHERE digest=?',hashToken(challenge));
  if(!r||r.purpose!==purpose||r.session_tag!==sessionTag||r.expires<=Date.now()||r.attempts>=5||blocked(r.member_id)||r.password_tag!==passwordTag(r.member_id))return null;
  return r;
 }
 function check(r,code,recovery){
  if(!r)return false;
  run('UPDATE mail_challenges SET attempts=attempts+1 WHERE digest=?',r.digest);
  if(recovery){
   if(r.purpose!=='login'||typeof code!=='string'||!/^[a-f0-9]{32}$/.test(code))return false;
   return Boolean(run('DELETE FROM mail_recovery_codes WHERE member_id=? AND digest=?',r.member_id,hashToken(code)).changes);
  }
  return typeof code==='string'&&/^\d{8}$/.test(code)&&timingSafeEqual(Buffer.from(r.code_hash,'hex'),Buffer.from(codeHash(r.digest,code),'hex'));
 }
 function finish(id,purpose,challenge,code,sessionTag){
  const r=challengeRow(challenge,purpose,sessionTag);
  if(r?.member_id!==id||!check(r,code,false))return null;
  const a=account(id);let codes=[];
  if(purpose==='verify'){
   if(a?.login_codes||get('SELECT member_id FROM member_mail_security WHERE email=? AND member_id<>?',r.email,id))return null;
   run('INSERT INTO member_mail_security(member_id,email) VALUES(?,?) ON CONFLICT(member_id) DO UPDATE SET email=excluded.email,verified_at=CURRENT_TIMESTAMP',id,r.email);
  }else{
   if(!a||a.email!==r.email||Boolean(a.login_codes)===(purpose==='enable'))return null;
   run('UPDATE member_mail_security SET login_codes=? WHERE member_id=?',Number(purpose==='enable'),id);
   run('DELETE FROM mail_recovery_codes WHERE member_id=?',id);
   if(purpose==='enable'){
    codes=Array.from({length:8},()=>randomBytes(16).toString('hex'));
    for(const c of codes)run('INSERT INTO mail_recovery_codes VALUES(?,?)',hashToken(c),id);
   }
  }
  invalidate(id);
  run('DELETE FROM password_resets WHERE member_id=?',id);
  return {codes};
 }
 function loginStart(id){const a=account(id);if(!a?.login_codes)return null;return {...issue(id,'login',a.email),email:a.email};}
 function loginFinish(challenge,code,recovery){
  const r=challengeRow(challenge,'login');
  const a=r&&account(r.member_id);
  if(!r||!a?.login_codes||a.email!==r.email||!check(r,code,recovery))return null;
  invalidate(r.member_id);
  return r.member_id;
 }
 async function deliver(c,purpose){
  if(!mailer.configured)return false;
  const titles={verify:'Potwierdzenie adresu e-mail',enable:'Włączenie kodów logowania',disable:'Wyłączenie kodów logowania',login:'Kod logowania'};
  try{await mailer.send(c.email,titles[purpose],titles[purpose]+'\nKod: '+c.code+'\nWażny przez 5 minut. Nie udostępniaj kodu. Jeśli nie inicjowałeś tej operacji, zignoruj wiadomość.');return true;}catch{return false;}
 }
 return {status,account,cooldown,invalidate,prepare,finish,loginStart,loginFinish,deliver,passwordTag};
}
