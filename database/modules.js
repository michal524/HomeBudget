export const moduleGroups=[
 ['Finanse',[['dashboard','Pulpit finansowy'],['my-expenses','Moje wydatki'],['decision-queue','Zgłoszenia do decyzji'],['invoices','Faktury i płatności'],['suppliers','Kontrahenci']]],
 ['Organizacja',[['calendar','Kalendarz wydarzeń'],['notifications','Powiadomienia'],['access-workflow','Obieg wniosków o dostęp']]],
 ['Raportowanie',[['analytics','Analizy finansowe'],['budget-report','Budżety i wykresy'],['decision-history','Decyzje i dokumenty'],['category-report','Raport kategorii'],['corrections','Korekty finansowe'],['archives','Archiwum budżetów'],['legacy','Wcześniejsze zgłoszenia']]]
];
export const moduleKeys=moduleGroups.flatMap(([,items])=>items.map(([id])=>id));
export const moduleLabels=Object.fromEntries(moduleGroups.flatMap(([,items])=>items));
const adminModules=['users','departments','periods','category-settings','audit'];
const baseModules=['today','profile','accessibility'];
export function installModules(get,run,exec){
 if(get("SELECT name FROM sqlite_master WHERE type='table' AND name='member_module_state'",[]))return false;
 exec(`CREATE TABLE member_module_state(member_id TEXT PRIMARY KEY REFERENCES members(id),reviewed INTEGER NOT NULL CHECK(reviewed IN(0,1)),revision INTEGER NOT NULL DEFAULT 0) STRICT;
 CREATE TABLE member_module_grants(member_id TEXT NOT NULL REFERENCES members(id),module TEXT NOT NULL,PRIMARY KEY(member_id,module)) STRICT;
 INSERT INTO member_module_state(member_id,reviewed) SELECT id,1 FROM members;
 CREATE TRIGGER member_module_new AFTER INSERT ON members BEGIN INSERT INTO member_module_state(member_id,reviewed) VALUES(NEW.id,0); END;`);
 for(const key of moduleKeys)run('INSERT INTO member_module_grants(member_id,module) SELECT id,? FROM members',[key]);
 return true;
}
export function moduleState(get,rows,id,role){
 const s=get('SELECT reviewed,revision FROM member_module_state WHERE member_id=?',[id]);
 const grants=role==='admin'?[...moduleKeys,...adminModules]:rows('SELECT module FROM member_module_grants WHERE member_id=?',[id]).map(r=>r.module).filter(k=>moduleKeys.includes(k));
 return {grants,reviewed:role==='admin'||Boolean(s?.reviewed),revision:s?.revision??0};
}
export function canModule(actor,key){return baseModules.includes(key)||actor.role==='admin'||Boolean(actor.modules?.grants.includes(key));}
export function requireModule(actor,key){if(!canModule(actor,key))throw Object.assign(Error('Administrator nie przyznał dostępu do tego modułu.'),{status:403});}
export function saveModules(get,rows,run,id,input){
 const target=get('SELECT role FROM members WHERE id=?',[id]);
 if(!target||target.role==='admin')throw Object.assign(Error('Administrator ma stały pełny dostęp. Wybierz inne konto.'),{status:400});
 const previous=moduleState(get,rows,id,target.role);
 if(!input||!Array.isArray(input.grants)||input.grants.length>moduleKeys.length||input.grants.some(k=>!moduleKeys.includes(k))||new Set(input.grants).size!==input.grants.length||!Number.isSafeInteger(input.expectedRevision))throw Object.assign(Error('Sprawdź listę modułów.'),{status:400});
 if(previous.revision!==input.expectedRevision)throw Object.assign(Error('Uprawnienia zostały zmienione. Odśwież panel.'),{status:409});
 const next=moduleKeys.filter(k=>input.grants.includes(k));
 run('DELETE FROM member_module_grants WHERE member_id=?',[id]);
 for(const key of next)run('INSERT INTO member_module_grants VALUES(?,?)',[id,key]);
 run('INSERT INTO member_module_state(member_id,reviewed,revision) VALUES(?,1,1) ON CONFLICT(member_id) DO UPDATE SET reviewed=1,revision=revision+1',[id]);
 return {added:next.filter(k=>!previous.grants.includes(k)),removed:previous.grants.filter(k=>!next.includes(k)),reviewed:true};
}
export function documentAccess(actor,expense){
 if(!expense)return false;
 return expense.member_id===actor.id&&canModule(actor,'my-expenses')||
   actor.role==='treasurer'&&(expense.status==='pending'?canModule(actor,'decision-queue'):canModule(actor,'decision-history'));
}
export function restrictLedger(result,actor){
 const has=k=>canModule(actor,k);
 if(!has('invoices')&&!has('suppliers')){delete result.ledger;return;}
 const l=result.ledger;
 if(!has('invoices')){l.invoices=[];l.payments=[];l.eligible=[];l.events=[];l.canWrite=false;}
 if(!has('suppliers')){
  l.canManageSuppliers=false;
  // Invoice creation requires only the active supplier identifier and name.
  l.suppliers=l.canWrite?l.suppliers?.filter(s=>s.active).map(({id,name,active})=>({id,name,active})):undefined;
 }
 if(!has('decision-history'))for(const r of l.eligible)r.documents=[];
}
export function restrictWorkspace(result,actor){
 const has=k=>canModule(actor,k);
 result.modules=actor.modules;
 if(!has('my-expenses'))result.requests=[];
 if(!has('legacy'))result.legacy=[];
 if(!has('decision-queue'))delete result.queue;
 if(!has('decision-history'))delete result.history;
 if(!has('budget-report'))delete result.budgets;
 if(!has('category-report'))delete result.categoryTotals;
 if(!has('archives'))delete result.archives;
 if(!has('corrections'))result.corrections=[];
 if(!has('dashboard'))delete result.dashboard;
 if(!has('analytics'))delete result.analytics;
 if(!has('calendar'))result.events=[];
 if(!has('my-expenses')&&!has('dashboard')&&!has('budget-report')&&result.department)result.department={id:result.department.id,name:result.department.name};
 if(!has('my-expenses')&&!has('category-report'))result.categories=[];
 if(!['dashboard','my-expenses','budget-report','category-report','analytics','archives','decision-history','decision-queue','invoices','corrections','legacy'].some(has))delete result.period;
 result.permissions={...result.permissions,submit_expenses:result.permissions.submit_expenses&&has('my-expenses'),decide_expenses:result.permissions.decide_expenses&&(has('decision-queue')||has('decision-history')||has('invoices')||has('suppliers'))};
 if(!has('notifications'))result.notifications=[];
 else result.notifications=(result.notifications||[]).filter(n=>n.route==='access-workflow'?Boolean(result.accessWorkflow):n.route==='today'?(n.type==='budget'?has('dashboard')||has('my-expenses'):has('my-expenses')):has(n.route));
 return result;
}
export function newAccountNotices(rows,actor){
 if(actor.role!=='admin')return [];
 return rows("SELECT m.id,m.login,s.created_at FROM member_module_state ms JOIN members m ON m.id=ms.member_id LEFT JOIN account_state s ON s.member_id=m.id WHERE ms.reviewed=0 AND m.role<>'admin' ORDER BY s.created_at DESC,m.id",[]).map(r=>({key:'new-account:'+r.id,type:'account',title:'Nowe konto oczekuje na dostęp',detail:r.login,route:'users',date:r.created_at||''}));
}
export function routeModule(path,input){
 const p=path.toLowerCase().replace(/\/+$/,'')||'/';
 if(p==='/calendar')return 'calendar';
 if(p==='/notifications/read')return 'notifications';
 if(p==='/requests'||/^\/requests\/[^/]+\/documents$/.test(p))return 'my-expenses';
 if(/^\/requests\/[^/]+\/decision$/.test(p))return 'decision-queue';
 if(/^\/requests\/[^/]+\/corrections$/.test(p))return 'corrections';
 if(/^\/requests\/[^/]+\/settlement$/.test(p))return 'decision-history';
 if(p==='/invoices')return String(input?.action||'').startsWith('supplier_')?'suppliers':'invoices';
 if(/^\/users(?:\/|$)/.test(p))return 'users';
 if(/^\/departments(?:\/|$)/.test(p))return 'departments';
 if(p==='/periods')return 'periods';
 if(p==='/categories'||p==='/category-limits')return 'category-settings';
}
