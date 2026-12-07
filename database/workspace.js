import {workflowSnapshot,workflowNotices} from './access-workflow.js';
import {canModule,restrictLedger,newAccountNotices} from './modules.js';
import { readAccessibility } from './accessibility.js';
import { readAppearance } from './appearance.js';
import { invoiceSnapshot, invoiceNotifications } from './invoices.js';
import { analyticsSnapshot } from './analytics.js';
import { profileValues } from './profiles.js';

export const workspaceSchema=`
CREATE TABLE IF NOT EXISTS organization_events (
 id TEXT PRIMARY KEY, creator_id TEXT NOT NULL REFERENCES members(id),
 scope TEXT NOT NULL CHECK(scope IN ('personal','department','organization')),
 department_id TEXT REFERENCES departments(id),
 title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 100),
 event_date TEXT NOT NULL, event_time TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('meeting','deadline','reminder','other')),
 note TEXT NOT NULL CHECK(length(note)<=500), revision INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((scope='department' AND department_id IS NOT NULL) OR (scope<>'department' AND department_id IS NULL))
) STRICT;
CREATE INDEX IF NOT EXISTS organization_events_date ON organization_events(event_date);
CREATE TABLE IF NOT EXISTS notification_reads (
 member_id TEXT NOT NULL REFERENCES members(id), notification_key TEXT NOT NULL,
 read_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(member_id,notification_key)
) STRICT;
CREATE TABLE IF NOT EXISTS member_contacts (
 member_id TEXT PRIMARY KEY REFERENCES members(id), phone TEXT NOT NULL
) STRICT;
`;
export class WorkspaceError extends Error{constructor(message,status=400){super(message);this.status=status;}}
const fail=(message,status)=>{throw new WorkspaceError(message,status);};
const string=(v,max,label,required=false)=>{if(typeof v!=='string'||v.trim().length>max||(required&&!v.trim()))fail('Sprawdź pole: '+label+'.');return v.trim();};
export function validDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'2000-01-01'||value>'9998-12-31')return false;
 const d=new Date(value+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
}
export function localToday(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Warsaw',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');
}
function canSee(row,actor){
 return row.scope==='personal'?row.creator_id===actor.id:row.scope==='organization'||actor.role==='admin'||row.department_id===actor.departmentId;
}
function canEdit(row,actor){
 return canSee(row,actor)&&(row.scope==='personal'?row.creator_id===actor.id:actor.role==='admin'||(row.scope==='department'&&actor.role==='manager'&&row.department_id===actor.departmentId));
}
export function eventRows(rows,actor){
 return rows(`SELECT e.*,d.name department_name FROM organization_events e LEFT JOIN departments d ON d.id=e.department_id
 WHERE (e.scope='personal' AND e.creator_id=?) OR e.scope='organization' OR (e.scope='department' AND (?='admin' OR e.department_id=?))
 ORDER BY e.event_date,e.event_time,e.id`,[actor.id,actor.role,actor.departmentId??null]).map(row=>({...row,canEdit:canEdit(row,actor)}));
}
export function saveEvent(get,run,actor,id,input){
 const action=input?.action;
 if(!['create','update','delete'].includes(action))fail('Nieprawidłowa operacja kalendarza.');
 const old=action==='create'?null:get('SELECT * FROM organization_events WHERE id=?',[input.id??'']);
 if(action!=='create'){
  if(!old||!canSee(old,actor))fail('Nie znaleziono wydarzenia.',404);
  if(!canEdit(old,actor))fail('Nie możesz zmienić tego wydarzenia.',403);
  if(input.expectedRevision!==old.revision)fail('Wydarzenie zostało zmienione. Odśwież kalendarz.',409);
  if(action==='delete'){run('DELETE FROM organization_events WHERE id=?',[old.id]);return {id:old.id,scope:old.scope,departmentId:old.department_id,action};}
 }
 const scope=input.scope,departmentId=scope==='department'?input.departmentId:null;
 if(!['personal','department','organization'].includes(scope))fail('Wybierz zakres wydarzenia.');
 if(scope==='organization'&&actor.role!=='admin')fail('Tylko administrator tworzy wydarzenia organizacji.',403);
 if(scope==='department'){
  if(actor.role!=='admin'&&!(actor.role==='manager'&&departmentId===actor.departmentId))fail('Brak uprawnienia do kalendarza działu.',403);
  if(typeof departmentId!=='string'||!get('SELECT id FROM departments WHERE id=?',[departmentId]))fail('Wybierz istniejący dział.');
 }
 if(old&&(old.scope!==scope||old.department_id!==departmentId))fail('Nie można zmienić odbiorców istniejącego wydarzenia. Utwórz nowe.');
 const title=string(input.title,100,'tytuł',true),note=string(input.note??'',500,'opis');
 const date=input.date,time=input.time??'',kind=input.kind;
 if(!validDate(date)||(time!==''&&(typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)))||!['meeting','deadline','reminder','other'].includes(kind))fail('Sprawdź datę, godzinę i rodzaj wydarzenia.');
 if(old)run('UPDATE organization_events SET title=?,event_date=?,event_time=?,kind=?,note=?,revision=revision+1 WHERE id=?',[title,date,time,kind,note,old.id]);
 else{
  if(get('SELECT COUNT(*) n FROM organization_events WHERE creator_id=?',[actor.id]).n>=500)fail('Limit 500 wydarzeń na konto. Usuń niepotrzebne wydarzenia.',409);
  run('INSERT INTO organization_events(id,creator_id,scope,department_id,title,event_date,event_time,kind,note) VALUES(?,?,?,?,?,?,?,?,?)',[id,actor.id,scope,departmentId,title,date,time,kind,note]);
 }
 return {id:old?.id??id,scope,departmentId,action};
}
export function saveOwnProfile(get,run,id,input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['first_name','last_name','email','phone'].includes(k)))fail('Możesz edytować wyłącznie własne dane kontaktowe.');
 const old=get('SELECT * FROM member_profiles WHERE member_id=?',[id]);
 const values=profileValues(id,{first_name:input.first_name,last_name:input.last_name,email:input.email,job_title:old?.job_title??'',view_budgets:Boolean(old?.view_budgets),view_history:Boolean(old?.view_history)});
 const phone=string(input.phone??'',40,'telefon');
 if(phone&&!/^[+\d ()-]{3,40}$/.test(phone))fail('Wpisz poprawny numer telefonu.');
 run(`INSERT INTO member_profiles(member_id,first_name,last_name,email,job_title,view_budgets,view_history) VALUES(?,?,?,?,?,?,?)
 ON CONFLICT(member_id) DO UPDATE SET first_name=excluded.first_name,last_name=excluded.last_name,email=excluded.email`,values);
 run('INSERT INTO member_contacts(member_id,phone) VALUES(?,?) ON CONFLICT(member_id) DO UPDATE SET phone=excluded.phone',[id,phone]);
}
const money=new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'});
export function notificationItems(result,today=localToday()){
 const items=[];
 const add=(key,type,title,detail,route,date='')=>items.push({key,type,title,detail,route,date});
 for(const row of result.requests||[]){
  if(row.member_id!==result.id)continue;
  if(['approved','rejected'].includes(row.status))add('decision:'+row.id+':'+row.status,'expense',row.status==='approved'?'Wydatek zatwierdzony':'Wydatek odrzucony',row.purpose+' · '+money.format(row.cents/100),result.role==='member'?'my-expenses':'today',row.decided_at||'');
  if(row.correction_revision>0)add('correction:'+row.id+':'+row.correction_revision,'expense','Zmieniono kwotę wydatku',row.purpose+' · '+money.format(row.cents/100),result.role==='member'?'my-expenses':'today',row.decided_at||'');
  const state=row.documentState;
  if(state?.status==='awaiting')add('proof:'+row.id+':'+state.revision,'document','Dołącz dokument zakupu',row.purpose,result.role==='member'?'my-expenses':'today',row.decided_at||'');
  if(state?.status==='settled')add('settled:'+row.id+':'+state.revision+':'+state.proof_count,'document','Wydatek rozliczony',row.purpose,result.role==='member'?'my-expenses':'today',row.decided_at||'');
 }
 if(result.permissions?.decide_expenses){
  for(const row of result.queue||[])if(row.member_id!==result.id)add('queue:'+row.id,'expense','Nowe zgłoszenie do decyzji',row.purpose+' · '+money.format(row.cents/100),'decision-queue',row.created_at||'');
  for(const row of result.history||[])if(row.documentState?.canSettle)add('review:'+row.id+':'+row.documentState.revision+':'+row.documentState.proof_count,'document','Dokumenty do weryfikacji',row.purpose,'decision-history',row.decided_at||'');
 }
 const budgets=result.dashboard?.filter(r=>r.active)||[];
 if(result.role==='member'&&result.department)budgets.push({department_id:result.department.id,department:result.department.name,budget_cents:result.department.budget_cents,approved:result.department.spent,period_id:result.period.id});
 for(const row of budgets){
  if(row.budget_cents<=0)continue;
  const ratio=row.approved/row.budget_cents,level=ratio>=1?100:ratio>=.9?90:ratio>=.8?80:0;
  if(level)add('budget:'+row.period_id+':'+row.department_id+':'+level,'budget','Wykorzystano co najmniej '+level+'% budżetu',row.department,'today');
 }
 const end=new Date(today+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+7);const until=end.toISOString().slice(0,10);
 for(const row of result.events||[])if(row.source!=='invoice'&&row.event_date>=today&&row.event_date<=until)add('event:'+row.id+':'+row.revision,'event',row.event_date===today?'Wydarzenie dzisiaj':'Nadchodzące wydarzenie',row.title+' · '+row.event_date+(row.event_time?' '+row.event_time:''),'calendar',row.event_date);
 // Current actionable notifications, not a second accounting/audit log.
 if(result.ledger)items.push(...invoiceNotifications(result.ledger,today));
 return items.sort((a,b)=>a.type==='event'&&b.type==='event'?a.date.localeCompare(b.date):a.type==='event'?-1:b.type==='event'?1:b.date.localeCompare(a.date)||a.key.localeCompare(b.key));
}
export function enrichWorkspace(get,rows,actor,result){
 const scoped={...actor,departmentId:result.department?.id??null};
 result.events=eventRows(rows,scoped);
 result.appearance=readAppearance(get,actor.id);
 result.accessibility=readAccessibility(get,actor.id);
 result.contact=get('SELECT phone FROM member_contacts WHERE member_id=?',[actor.id])||{phone:''};
 result.account=get('SELECT created_at,last_login FROM account_state WHERE member_id=?',[actor.id])||{};
 result.calendarToday=localToday();
 result.ledger=invoiceSnapshot(rows,actor,result,result.calendarToday);
 restrictLedger(result,actor);
 result.events=[...(canModule(actor,'calendar')?result.events:[]),...(canModule(actor,'calendar')?result.ledger?.events||[]:[])].sort((a,b)=>a.event_date.localeCompare(b.event_date)||a.event_time.localeCompare(b.event_time)||a.id.localeCompare(b.id));
 result.analytics=canModule(actor,'analytics')?analyticsSnapshot(rows,result):undefined;
 if(result.analytics&&!canModule(actor,'category-report'))result.analytics.categories=[];
 if(result.analytics&&!canModule(actor,'invoices')){delete result.analytics.invoiceRows;delete result.analytics.invoiceScope;}
 result.accessWorkflow=workflowSnapshot(get,rows,actor);
 const read=new Set(rows('SELECT notification_key FROM notification_reads WHERE member_id=?',[actor.id]).map(r=>r.notification_key));
 result.notifications=[...notificationItems(result,result.calendarToday),...newAccountNotices(rows,actor),...workflowNotices(result.accessWorkflow,actor)].map(item=>({...item,read:read.has(item.key)}));
 return result;
}
export function markNotifications(run,actor,items,input){
 const key=input?.key;
 if(typeof key!=='string'||(key!=='all'&&!items.some(item=>item.key===key)))fail('Powiadomienie jest niedostępne.',404);
 for(const item of items)if(key==='all'||item.key===key)run('INSERT INTO notification_reads(member_id,notification_key) VALUES(?,?) ON CONFLICT DO NOTHING',[actor.id,item.key]);
}
