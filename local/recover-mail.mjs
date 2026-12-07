import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHash} from 'node:crypto';
import {issueReset,resetLifetime,auditInsert} from '../database/account-security.js';
const login=process.argv[2];
if(!process.env.CLUB_DB_PATH||!login||process.env.HOMEBUDGET_OWNER_RECOVERY!=='confirmed')throw Error('Użyj lokalnego aktualizatora w trybie recover-mail.');
const db=new DatabaseSync(process.env.CLUB_DB_PATH);
try{
 db.exec('BEGIN IMMEDIATE');
 let token;
 try{
  const member=db.prepare('SELECT m.id,COALESCE(s.blocked,0) blocked FROM members m LEFT JOIN account_state s ON s.member_id=m.id WHERE m.login=?').get(login);
  if(!member||member.blocked)throw Error('Konto nie istnieje lub jest zablokowane.');
  for(const table of ['mail_challenges','mail_cooldowns','mail_recovery_codes','member_mail_security','sessions','password_resets'])db.prepare('DELETE FROM '+table+' WHERE member_id=?').run(member.id);
  token=randomBytes(32).toString('hex');
  db.prepare(issueReset).run(createHash('sha256').update(token).digest('hex'),member.id,Date.now()+resetLifetime);
  db.prepare(auditInsert).run(member.id,member.id,'mail_owner_recovery',JSON.stringify({localOwner:true}));
  db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}
 console.log('Usunięto zabezpieczenia e-mail wybranego konta i unieważniono sesje.\nAwaryjny kod zmiany hasła (ważny 15 minut):\n'+token+'\nZachowaj go wyłącznie dla właściciela konta. Uruchom aplikację i zweryfikuj nowy adres.');
}finally{db.close();}
