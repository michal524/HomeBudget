import {moduleLabels} from '../database/modules.js';
export function unitName(value){
  if(typeof value!=='string')return value;
  return value.replace(/^Wydział Mechaniczny$/u,'Dział Mechaniczny').replace(/^Wydział /u,'Dział ');
}
// Present existing labels without changing database values, identifiers or API semantics.
export function organizationView(data){
  if(!data||typeof data!=='object')return data;
  const transform=(row,keys)=>{const copy={...row};for(const key of keys)if(typeof copy[key]==='string')copy[key]=unitName(copy[key]);return copy;};
  const result={...data};
  if(data.department)result.department=transform(data.department,['name']);
  for(const key of ['departments','budgets','dashboard','history','requests','queue','categoryTotals','archives','corrections','events']){
    if(Array.isArray(data[key]))result[key]=data[key].map(row=>transform(row,['name','department','department_name']));
  }
  if(data.analytics)result.analytics={...data.analytics,allocations:data.analytics.allocations.map(row=>transform(row,['department']))};
  if(data.ledger)result.ledger={...data.ledger,invoices:data.ledger.invoices.map(row=>transform(row,['department'])),eligible:data.ledger.eligible.map(row=>transform(row,['department']))};
  return result;
}
const roleNames={admin:'Administrator',manager:'Kierownik działu',member:'Pracownik',treasurer:'Skarbnik'};
const kindNames={quote:'Oferta',invoice:'Faktura',receipt:'Paragon',payment:'Potwierdzenie płatności',proof:'Inny dokument'};
const fmt=new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'});
const amount=cents=>Number.isSafeInteger(cents)?fmt.format(cents/100):'—';
export function auditFacts(row,departments=[],categories=[]){
  let d;try{d=typeof row.details==='string'?JSON.parse(row.details):row.details;}catch{return [['Szczegóły','Nie można odczytać zapisu tej operacji.']];}
  if(!d||typeof d!=='object'||Array.isArray(d))return [];
  const facts=[], add=(key,value)=>{if(value!==undefined&&value!==null&&value!=='')facts.push([key,String(value)]);};
  const department=id=>id==null?'Bez przypisania':departments.find(x=>x.id===id)?.name||'Dział archiwalny lub niedostępny';
  const category=id=>categories.find(x=>x.id===id)?.name||'Kategoria archiwalna lub niedostępna';
  const period=id=>id==='legacy'?'Okres początkowy':id;
  const scope=(all,own)=>all===true?'Cała organizacja':own===true?'Własny dział':all===false||own===false?'Brak dodatkowego dostępu':undefined;
  const yes=v=>typeof v==='boolean'?(v?'Tak':'Nie'):undefined;
  switch(row.action){
    case 'department_declared':add('Deklaracja działu',department(d.departmentId));break;
    case 'access_create':case 'access_save':case 'access_submit':case 'access_approve':case 'access_return':case 'access_reject':add('Wniosek',d.requestId);add('Dział',department(d.departmentId));add('Status',({draft:'Roboczy',pending:'Oczekujący',returned:'Do poprawy',approved:'Zatwierdzony',rejected:'Odrzucony'})[d.status]);break;
    case 'modules_changed':add('Nadano',(d.added||[]).map(k=>moduleLabels[k]||k).join(', ')||'Brak');add('Odebrano',(d.removed||[]).map(k=>moduleLabels[k]||k).join(', ')||'Brak');break;
    case 'user_created':case 'user_updated':
      add('Rola',roleNames[d.role]||'Nieznana rola');if('departmentId'in d)add('Dział',department(d.departmentId));
      if(d.profileChanged===true)add('Profil','Zaktualizowano');
      add('Podgląd budżetów',d.role==='manager'?'Własny dział':d.role==='treasurer'||d.role==='admin'?'Cała organizacja':scope(d.viewBudgets,d.permissions?.department_budgets));
      add('Historia decyzji',d.role==='manager'?'Własny dział':d.role==='treasurer'||d.role==='admin'?'Cała organizacja':scope(d.viewHistory,d.permissions?.department_history));
      if(d.role==='member')add('Zgłaszanie wydatków',yes(d.permissions?.submit_expenses));
      if(d.role==='treasurer')add('Podejmowanie decyzji',yes(d.permissions?.decide_expenses));
      break;
    case 'category_limit_changed':
      add('Dział',department(d.departmentId));add('Kategoria',category(d.categoryId));add('Okres',period(d.periodId));
      add('Poprzedni limit',d.previousLimitCents===null?'Bez limitu':amount(d.previousLimitCents));
      add('Nowy limit',d.limitCents===null?'Bez limitu':amount(d.limitCents));break;
    case 'calendar_create':case 'calendar_update':case 'calendar_delete':add('Zakres',d.scope==='organization'?'Cała organizacja':'Dział');if(d.departmentId)add('Dział',department(d.departmentId));break;
    case 'supplier_create':case 'supplier_update':add('Kontrahent',d.name);break;
    case 'supplier_status':add('Aktywny',yes(d.active));break;
    case 'invoice_create':case 'invoice_void':case 'payment_add':case 'payment_reverse':add('Dział',department(d.departmentId));add('Kwota',amount(d.cents));break;
    case 'category_created':add('Kategoria',d.name);break;
    case 'department_change':add('Dział',d.name?unitName(d.name):department(d.id));add('Budżet',amount(d.budgetCents));break;
    case 'period_opened':add('Zamknięty okres',period(d.previous));add('Nowy okres',period(d.next));break;
    case 'expense_corrected':add('Dział',department(d.departmentId));add('Okres',period(d.periodId));add('Korekta nr',d.revision);add('Poprzednia kwota',amount(d.beforeCents));add('Nowa kwota',amount(d.afterCents));break;
    case 'expense_settled':add('Kwota rozliczona',amount(d.actualCents));add('Dokumenty',d.proofCount);break;
    case 'document_attached':add('Rodzaj dokumentu',kindNames[d.kind]||'Dokument');if(Number.isFinite(d.sizeBytes))add('Rozmiar',Math.ceil(d.sizeBytes/1024)+' KB');break;
    default:break;
  }
  return facts;
}
export function monthGrid(year,month){
  const first=new Date(year,month,1),offset=(first.getDay()+6)%7,count=new Date(year,month+1,0).getDate();
  return Array.from({length:Math.ceil((offset+count)/7)*7},(_,i)=>i>=offset&&i<offset+count?i-offset+1:null);
}
export function localDateKey(date){return String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');}
