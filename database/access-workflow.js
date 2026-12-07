import {moduleKeys,moduleState,canModule,saveModules} from './modules.js';
import {profileValues,saveProfile} from './profiles.js';
import {permissionQuery,savePermissions} from './permissions.js';
export const accessSchema=`
 CREATE TABLE IF NOT EXISTS department_declarations(member_id TEXT PRIMARY KEY REFERENCES members(id),department_id TEXT NOT NULL REFERENCES departments(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) STRICT;
 CREATE TABLE IF NOT EXISTS access_requests(
 id TEXT PRIMARY KEY, target_id TEXT NOT NULL REFERENCES members(id),department_id TEXT NOT NULL REFERENCES departments(id),
 author_id TEXT NOT NULL REFERENCES members(id),status TEXT NOT NULL CHECK(status IN('draft','pending','returned','approved','rejected')),
 proposed TEXT NOT NULL,reason TEXT NOT NULL,approved TEXT,decision_reason TEXT,
 baseline_revision INTEGER NOT NULL,baseline_department TEXT,revision INTEGER NOT NULL DEFAULT 1,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
 ) STRICT;
 CREATE UNIQUE INDEX IF NOT EXISTS access_one_open ON access_requests(target_id) WHERE status IN('draft','pending','returned');
 CREATE TABLE IF NOT EXISTS access_request_events(id INTEGER PRIMARY KEY,request_id TEXT NOT NULL REFERENCES access_requests(id),actor_id TEXT NOT NULL REFERENCES members(id),action TEXT NOT NULL,status TEXT NOT NULL,grants TEXT NOT NULL,reason TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP) STRICT;
 CREATE TRIGGER IF NOT EXISTS access_event_no_update BEFORE UPDATE ON access_request_events BEGIN SELECT RAISE(ABORT,'Historia jest niezmienna'); END;
 CREATE TRIGGER IF NOT EXISTS access_event_no_delete BEFORE DELETE ON access_request_events BEGIN SELECT RAISE(ABORT,'Historia jest niezmienna'); END;
 CREATE TABLE IF NOT EXISTS access_mail_limits(member_id TEXT NOT NULL REFERENCES members(id),kind TEXT NOT NULL,next_at INTEGER NOT NULL,PRIMARY KEY(member_id,kind)) STRICT;
`;
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};
export const employeeModules=moduleKeys.filter(k=>!['decision-queue','suppliers','access-workflow'].includes(k));
export const departmentCatalog='SELECT id,name FROM departments ORDER BY name,id';
export function registrationInput(get,id,input){
 if(input.departmentId===undefined)return null; // Legacy API/first administrator. Web forms require a declaration.
 if(typeof input.departmentId!=='string'||!get('SELECT id FROM departments WHERE id=?',[input.departmentId]))fail('Wybierz istniejący dział.');
 const profile=profileValues(id,{first_name:input.first_name??'',last_name:input.last_name??'',email:input.email??'',job_title:input.job_title??'',view_budgets:false,view_history:false});
 if(!profile[1]||!profile[2]||!profile[3]||!profile[4])fail('Uzupełnij imię, nazwisko, e-mail i stanowisko.');
 return {departmentId:input.departmentId,profile};
}
export function recordDeclaration(run,id,record){
 if(!record)return;
 run(saveProfile,record.profile);
 run('INSERT INTO department_declarations(member_id,department_id) VALUES(?,?)',[id,record.departmentId]);
}
const targetQuery=`SELECT m.id,m.login,m.role,p.first_name,p.last_name,p.job_title,
 a.department_id assigned_department,d.department_id declared_department,COALESCE(a.department_id,d.department_id) department_id,dep.name department,
 COALESCE(s.blocked,0) blocked
 FROM members m LEFT JOIN member_profiles p ON p.member_id=m.id LEFT JOIN assignments a ON a.member_id=m.id
 LEFT JOIN department_declarations d ON d.member_id=m.id LEFT JOIN departments dep ON dep.id=COALESCE(a.department_id,d.department_id)
 LEFT JOIN account_state s ON s.member_id=m.id`;
export function workflowManager(actor,get){
 return actor.role==='manager'&&canModule(actor,'access-workflow')?get('SELECT department_id FROM assignments WHERE member_id=?',[actor.id])?.department_id:null;
}
export function workflowSnapshot(get,rows,actor){
 const dept=workflowManager(actor,get),admin=actor.role==='admin',own=get(targetQuery+' WHERE m.id=?',[actor.id]);
 const visible=admin?rows(targetQuery+" WHERE m.role='member' AND COALESCE(a.department_id,d.department_id) IS NOT NULL AND COALESCE(s.blocked,0)=0 ORDER BY m.login",[]):dept?rows(targetQuery+" WHERE m.role='member' AND COALESCE(a.department_id,d.department_id)=? AND COALESCE(s.blocked,0)=0 ORDER BY m.login",[dept]):[];
 const people=visible.map(t=>({...t,modules:moduleState(get,rows,t.id,t.role)}));
 const all=rows(`SELECT r.*,m.login target_login,author.login author_login,d.name department FROM access_requests r
 JOIN members m ON m.id=r.target_id JOIN members author ON author.id=r.author_id JOIN departments d ON d.id=r.department_id
 WHERE `+(admin?'1=1':dept?'(r.target_id=? OR (r.department_id=? AND EXISTS(SELECT 1 FROM members tm LEFT JOIN assignments a ON a.member_id=tm.id LEFT JOIN department_declarations dd ON dd.member_id=tm.id WHERE tm.id=r.target_id AND tm.role=\'member\' AND COALESCE(a.department_id,dd.department_id)=r.department_id)))':'r.target_id=?')+' ORDER BY r.updated_at DESC,r.id',admin?[]:dept?[actor.id,dept]:[actor.id]);
 const requests=all.filter(r=>admin||dept||r.status!=='draft').map(r=>({...r,proposed:JSON.parse(r.proposed),approved:r.approved===null?null:JSON.parse(r.approved),
 history:rows('SELECT e.id,e.action,e.status,e.grants,e.reason,e.created_at,m.login actor FROM access_request_events e JOIN members m ON m.id=e.actor_id WHERE request_id=? ORDER BY e.id',[r.id]).map(e=>({...e,grants:JSON.parse(e.grants)}))}));
 const pendingDeclaration=own?.declared_department&&!own.assigned_department&&own.role==='member'?{id:own.declared_department,name:own.department}:null;
 if(!admin&&!dept&&!pendingDeclaration&&!requests.length)return undefined;
 return {canPropose:Boolean(admin||dept),canDecide:admin,people,requests,declaration:pendingDeclaration};
}
export function workflowNotices(workflow,actor){
 if(!workflow)return [];
 const items=[];
 if(workflow.canPropose){
  for(const person of workflow.people)if(!person.assigned_department&&person.declared_department&&!workflow.requests.some(r=>r.target_id===person.id))items.push({key:'declaration:'+person.id,type:'account',title:'Nowa deklaracja działu',detail:person.login+' · '+person.department,route:'access-workflow',date:''});
  for(const r of workflow.requests)if((workflow.canDecide&&r.status==='pending')||(!workflow.canDecide&&['returned','approved','rejected'].includes(r.status)))items.push({key:'access:'+r.id+':'+r.revision,type:'account',title:r.status==='pending'?'Wniosek o dostęp do rozpatrzenia':'Decyzja: '+statusLabels[r.status],detail:r.target_login,route:'access-workflow',date:r.updated_at});
 }
 for(const r of workflow.requests)if(r.target_id===actor.id&&['approved','rejected','returned','pending'].includes(r.status))items.push({key:'access:'+r.id+':'+r.revision,type:'account',title:'Zmiana statusu wniosku o dostęp',detail:statusLabels[r.status],route:'access-workflow',date:r.updated_at});
 return items;
}
export const statusLabels={draft:'Roboczy',pending:'Oczekujący',returned:'Do poprawy',approved:'Zatwierdzony',rejected:'Odrzucony'};
const grantsOf=input=>{
 if(!Array.isArray(input)||input.length>employeeModules.length||input.some(k=>!employeeModules.includes(k))||new Set(input).size!==input.length)fail('Wybierz prawidłowe moduły pracownika.');
 return employeeModules.filter(k=>input.includes(k));
};
function reasonOf(input){
 if(typeof input!=='string'||!input.trim()||input.trim().length>1000)fail('Wpisz uzasadnienie (1–1000 znaków).');
 return input.trim();
}
function personFor(get,id){return get(targetQuery+' WHERE m.id=?',[id]);}
function validTarget(get,target){
 if(!target||target.role!=='member'||target.blocked||!target.department_id)fail('Pracownik nie jest dostępny lub nie ma deklaracji/przypisania działu.',409);
 return target;
}
function writeEvent(run,request,actor,action,grants,reason){
 run('INSERT INTO access_request_events(request_id,actor_id,action,status,grants,reason) VALUES(?,?,?,?,?,?)',[request.id,actor.id,action,request.status,JSON.stringify(grants),reason]);
}
export function changeAccessRequest(get,rows,run,actor,id,input){
 const admin=actor.role==='admin',dept=workflowManager(actor,get);
 if(!admin&&!dept)fail('Wymagany dostęp kierownika lub administratora.',403);
 const action=input?.action;
 if(action==='create'){
  const person=personFor(get,typeof input.targetId==='string'?input.targetId:'');
  if(!admin&&person?.department_id!==dept)fail('Pracownik nie jest dostępny w Twoim dziale.',404);
  const target=validTarget(get,person);
  if(get("SELECT id FROM access_requests WHERE target_id=? AND status IN('draft','pending','returned')",[target.id]))fail('Istnieje już otwarty wniosek.',409);
  const proposed=grantsOf(input.grants),reason=reasonOf(input.reason),state=moduleState(get,rows,target.id,target.role);
  run('INSERT INTO access_requests(id,target_id,department_id,author_id,status,proposed,reason,baseline_revision,baseline_department) VALUES(?,?,?,?,?,?,?,?,?)',[id,target.id,target.department_id,actor.id,'draft',JSON.stringify(proposed),reason,state.revision,target.assigned_department]);
  writeEvent(run,{id,status:'draft'},actor,action,proposed,reason);
  return {id,targetId:target.id,departmentId:target.department_id,authorId:actor.id,status:'draft',action};
 }
 const r=get('SELECT * FROM access_requests WHERE id=?',[input?.id??'']);
 if(!r||(!admin&&r.department_id!==dept))fail('Nie znaleziono wniosku.',404);
 if(r.revision!==input.expectedRevision)fail('Wniosek został zmieniony. Odśwież panel.',409);
 const target=personFor(get,r.target_id);
 if(!admin&&(!target||target.department_id!==dept||target.role!=='member'||target.blocked))fail('Pracownik nie należy już do Twojego działu.',403);
 let status=r.status,proposed=JSON.parse(r.proposed),reason=r.reason,approved=null,decisionReason=null,baseline=r.baseline_revision,baselineDept=r.baseline_department,change=null;
 if(['save','submit'].includes(action)){
  if(!['draft','returned'].includes(r.status))fail('Nie można edytować tego wniosku.',409);
  validTarget(get,target);if(target.department_id!==r.department_id)fail('Dział pracownika uległ zmianie.',409);
  proposed=grantsOf(input.grants);reason=reasonOf(input.reason);
  baseline=moduleState(get,rows,target.id,target.role).revision;baselineDept=target.assigned_department;
  if(input.expectedModuleRevision!==baseline)fail('Uprawnienia pracownika zmieniły się. Odśwież panel i zweryfikuj docelową listę modułów.',409);
  status=action==='submit'?'pending':r.status;
 }else if(['approve','return','reject'].includes(action)){
  if(!admin)fail('Wyłącznie administrator podejmuje decyzję.',403);
  if(r.status!=='pending'&&!(action==='reject'&&['draft','returned'].includes(r.status)))fail('Wniosek nie oczekuje na decyzję.',409);
  decisionReason=reasonOf(input.reason);
  status=action==='approve'?'approved':action==='return'?'returned':'rejected';
  if(action==='approve'){
   validTarget(get,target);
   if(target.department_id!==r.department_id||target.assigned_department!==r.baseline_department||moduleState(get,rows,target.id,target.role).revision!==r.baseline_revision)fail('Przypisanie lub dostęp pracownika zmieniły się. Zwróć wniosek do poprawy.',409);
   const author=get("SELECT m.id,m.role,a.department_id,COALESCE(s.blocked,0) blocked FROM members m LEFT JOIN assignments a ON a.member_id=m.id LEFT JOIN account_state s ON s.member_id=m.id WHERE m.id=?",[r.author_id]);
   if(!author||author.blocked||(author.role!=='admin'&&(author.role!=='manager'||author.department_id!==r.department_id||!canModule({...author,modules:moduleState(get,rows,author.id,author.role)},'access-workflow'))))fail('Wnioskodawca nie ma już uprawnień. Odrzuć wniosek i przygotuj nowy.',409);
   approved=grantsOf(input.grants);
   change=saveModules(get,rows,run,target.id,{grants:approved,expectedRevision:r.baseline_revision});
   run('INSERT INTO assignments(member_id,department_id) VALUES(?,?) ON CONFLICT(member_id) DO UPDATE SET department_id=excluded.department_id',[target.id,r.department_id]);
   // Only own-department scopes; keep existing explicit organization-wide profile grants unchanged.
   const old=get(permissionQuery,[target.id]);
   run(savePermissions,[target.id,Number(approved.includes('budget-report')),Number(approved.includes('decision-history')),old?.submit_expenses??1,old?.decide_expenses??1]);
  }
 }else fail('Nieznana operacja.');
 run('UPDATE access_requests SET author_id=?,status=?,proposed=?,reason=?,approved=?,decision_reason=?,baseline_revision=?,baseline_department=?,revision=revision+1,updated_at=CURRENT_TIMESTAMP WHERE id=?',[action==='submit'?actor.id:r.author_id,status,JSON.stringify(proposed),reason,approved===null?null:JSON.stringify(approved),decisionReason,baseline,baselineDept,r.id]);
 writeEvent(run,{id:r.id,status},actor,action,approved??proposed,decisionReason??reason);
 return {id:r.id,targetId:r.target_id,departmentId:r.department_id,authorId:action==='submit'?actor.id:r.author_id,status,action,change};
}
