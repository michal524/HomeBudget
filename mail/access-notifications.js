// Notices contain no employee names, reasons, module lists, or secrets.
// Only already verified recipients are eligible; per-recipient persistent cooldown
// limits registration-triggered email and repeated workflow actions.
import {moduleState,canModule} from '../database/modules.js';
export async function notifyAccess(rows,run,mailer,change){
 const messages={register:'Nowa deklaracja działu',submit:'Nowy wniosek o dostęp',approve:'Decyzja o dostępie',reject:'Decyzja o dostępie',return:'Wniosek do poprawy'};
 if(!messages[change.action])return {sent:0,failed:0,skipped:0};
 const people=rows(`SELECT m.id,m.role,a.department_id,s.email FROM member_mail_security s JOIN members m ON m.id=s.member_id
 LEFT JOIN assignments a ON a.member_id=m.id LEFT JOIN account_state st ON st.member_id=m.id LEFT JOIN first_password_changes fp ON fp.member_id=m.id
 WHERE COALESCE(st.blocked,0)=0 AND fp.member_id IS NULL ORDER BY m.id`,[]);
 const get=(q,p)=>rows(q,p)[0];
 const eligible=people.filter(p=>{
  const manager=p.role==='manager'&&p.department_id===change.departmentId&&canModule({...p,modules:moduleState(get,rows,p.id,p.role)},'access-workflow');
  if(change.action==='register')return manager||p.role==='admin';
  if(change.action==='submit')return p.role==='admin';
  return p.id===change.targetId||manager;
 });
 const result={sent:0,failed:0,skipped:0};
 const send=[];
 for(const p of eligible){
  if(!mailer.configured||send.length>=5){result.skipped++;continue;}
  const kind=change.action==='register'?'registration':'workflow',now=Date.now();
  if(get('SELECT next_at FROM access_mail_limits WHERE member_id=? AND kind=?',[p.id,kind])?.next_at>now){result.skipped++;continue;}
  run('INSERT INTO access_mail_limits(member_id,kind,next_at) VALUES(?,?,?) ON CONFLICT(member_id,kind) DO UPDATE SET next_at=excluded.next_at',[p.id,kind,now+(kind==='registration'?600000:60000)]);
  send.push(p);
 }
 await Promise.all(send.map(async p=>{try{await mailer.send(p.email,messages[change.action],'W aplikacji Budżet Twojej Organizacji pojawiła się aktualizacja obiegu wniosków o dostęp. Zaloguj się do aplikacji i sprawdź panel wniosków.');result.sent++;}catch{result.failed++;}}));
 return result;
}
