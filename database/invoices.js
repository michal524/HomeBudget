import { effectiveCents } from './corrections.js';

// All financial entries are PLN integer grosze, not transfers or new expenses.
// Suppliers can be edited/deactivated, invoices are historical snapshots,
// and payment mistakes are corrected by an append-only reversal.
export const invoiceSchema=`
 CREATE TABLE IF NOT EXISTS suppliers(
  id TEXT PRIMARY KEY,name TEXT NOT NULL,name_key TEXT NOT NULL UNIQUE,
  nip TEXT NOT NULL,address TEXT NOT NULL,email TEXT NOT NULL,phone TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),revision INTEGER NOT NULL DEFAULT 1
 ) STRICT;
 CREATE UNIQUE INDEX IF NOT EXISTS suppliers_nip ON suppliers(nip) WHERE nip<>'';
 CREATE TABLE IF NOT EXISTS registered_invoices(
  id TEXT PRIMARY KEY,expense_id TEXT NOT NULL REFERENCES expenses(id),
  supplier_id TEXT NOT NULL REFERENCES suppliers(id),supplier_name TEXT NOT NULL,supplier_nip TEXT NOT NULL,
  number TEXT NOT NULL,number_key TEXT NOT NULL,issued_date TEXT NOT NULL,due_date TEXT NOT NULL,
  cents INTEGER NOT NULL CHECK(cents BETWEEN 1 AND 99999999999),
  document_id TEXT REFERENCES expense_documents(id),creator_id TEXT NOT NULL REFERENCES members(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  void_at TEXT,void_by TEXT REFERENCES members(id),void_reason TEXT,
  revision INTEGER NOT NULL DEFAULT 1
 ) STRICT;
 CREATE UNIQUE INDEX IF NOT EXISTS active_invoice_number ON registered_invoices(supplier_id,number_key) WHERE void_at IS NULL;
 CREATE UNIQUE INDEX IF NOT EXISTS active_invoice_document ON registered_invoices(document_id) WHERE document_id IS NOT NULL AND void_at IS NULL;
 CREATE INDEX IF NOT EXISTS invoice_expense ON registered_invoices(expense_id);
 CREATE TABLE IF NOT EXISTS invoice_payments(
  id TEXT PRIMARY KEY,invoice_id TEXT NOT NULL REFERENCES registered_invoices(id),
  cents INTEGER NOT NULL CHECK(cents BETWEEN -99999999999 AND 99999999999 AND cents<>0),
  paid_date TEXT NOT NULL,method TEXT NOT NULL CHECK(method IN ('transfer','card','cash','other')),
  reference TEXT NOT NULL,actor_id TEXT NOT NULL REFERENCES members(id),
  reverses_id TEXT UNIQUE REFERENCES invoice_payments(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK((cents>0 AND reverses_id IS NULL) OR (cents<0 AND reverses_id IS NOT NULL))
 ) STRICT;
 CREATE INDEX IF NOT EXISTS payment_invoice ON invoice_payments(invoice_id);
 CREATE TRIGGER IF NOT EXISTS payment_no_update BEFORE UPDATE ON invoice_payments BEGIN SELECT RAISE(ABORT,'Płatność jest niezmienna'); END;
 CREATE TRIGGER IF NOT EXISTS payment_no_delete BEFORE DELETE ON invoice_payments BEGIN SELECT RAISE(ABORT,'Płatność jest niezmienna'); END;
 CREATE TRIGGER IF NOT EXISTS invoice_no_delete BEFORE DELETE ON registered_invoices BEGIN SELECT RAISE(ABORT,'Faktura jest niezmienna'); END;
 CREATE TRIGGER IF NOT EXISTS invoice_core_immutable BEFORE UPDATE OF expense_id,supplier_id,supplier_name,supplier_nip,number,number_key,issued_date,due_date,cents,document_id,creator_id,created_at ON registered_invoices BEGIN SELECT RAISE(ABORT,'Dane faktury są niezmienne'); END;
`;
export class InvoiceError extends Error{constructor(message,status=400){super(message);this.status=status;}}
const fail=(message,status)=>{throw new InvoiceError(message,status);};
const clean=(value,max,label,required=false)=>{
 if(typeof value!=='string')fail('Sprawdź pole: '+label+'.');
 const s=value.normalize('NFC').trim();
 if(s.length>max||(required&&!s)||/[\x00-\x1f\x7f]/u.test(s))fail('Sprawdź pole: '+label+'.');
 return s;
};
const key=s=>s.toLocaleLowerCase('pl').replace(/\s+/gu,' ');
const amount=v=>{if(!Number.isSafeInteger(v)||v<1||v>99999999999)fail('Podaj poprawną kwotę w PLN.');return v;};
const validDate=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v<'2000-01-01'||v>'9998-12-31')return false;const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;};
const financeWriter=actor=>actor.role==='treasurer'&&actor.permissions?.decide_expenses===true;
const fullReader=actor=>actor.role==='admin'||actor.role==='treasurer';
const supplierWriter=actor=>actor.role==='admin'||financeWriter(actor);
const paidSql=alias=>`COALESCE((SELECT SUM(cents) FROM invoice_payments WHERE invoice_id=${alias}.id),0)`;
export const invoiceCommitmentSql=`SELECT COALESCE(SUM(cents),0) n FROM registered_invoices WHERE expense_id=? AND void_at IS NULL`;
const methodNames=['transfer','card','cash','other'];
function supplierInput(input){
 const name=clean(input.name,120,'nazwa kontrahenta',true);
 const nip=clean(input.nip??'',20,'NIP').replace(/[ -]/g,'');
 if(nip&&(!/^\d{10}$/.test(nip)||[6,5,7,2,3,4,5,6,7].reduce((s,w,i)=>s+w*Number(nip[i]),0)%11!==Number(nip[9])))fail('Podaj poprawny polski NIP lub pozostaw puste pole.');
 const address=clean(input.address??'',200,'adres'),email=clean(input.email??'',254,'e-mail'),phone=clean(input.phone??'',40,'telefon');
 if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('Podaj poprawny e-mail.');
 if(phone&&!/^[+\d ()-]{3,40}$/.test(phone))fail('Podaj poprawny telefon.');
 return {name,nameKey:key(name),nip,address,email,phone};
}
function writeSupplier(get,run,actor,id,input){
 if(!supplierWriter(actor))fail('Brak uprawnienia do bazy kontrahentów.',403);
 const old=input.action==='supplier_create'?null:get('SELECT * FROM suppliers WHERE id=?',[input.id??'']);
 if(input.action!=='supplier_create'&&(!old||old.revision!==input.expectedRevision))fail('Kontrahent został zmieniony lub nie istnieje. Odśwież panel.',409);
 if(input.action==='supplier_status'){
  if(typeof input.active!=='boolean'||Number(input.active)===old.active)fail('Nieprawidłowy status kontrahenta.');
  run('UPDATE suppliers SET active=?,revision=revision+1 WHERE id=?',[Number(input.active),old.id]);
  return {id:old.id,active:input.active};
 }
 const v=supplierInput(input),target=old?.id??id;
 if(get("SELECT id FROM suppliers WHERE id<>? AND (name_key=? OR (nip<>'' AND nip=?))",[target,v.nameKey,v.nip]))fail('Kontrahent z tą nazwą lub NIP już istnieje.',409);
 if(old)run('UPDATE suppliers SET name=?,name_key=?,nip=?,address=?,email=?,phone=?,revision=revision+1 WHERE id=?',[v.name,v.nameKey,v.nip,v.address,v.email,v.phone,target]);
 else run('INSERT INTO suppliers(id,name,name_key,nip,address,email,phone) VALUES(?,?,?,?,?,?,?)',[target,v.name,v.nameKey,v.nip,v.address,v.email,v.phone]);
 return {id:target,name:v.name};
}
function invoiceForWrite(get,actor,input){
 const row=get(`SELECT i.*,e.member_id,e.department_id,ep.period_id,${paidSql('i')} paid FROM registered_invoices i JOIN expenses e ON e.id=i.expense_id JOIN expense_periods ep ON ep.expense_id=e.id WHERE i.id=?`,[input.id??'']);
 if(!row||row.void_at)fail('Nie znaleziono aktywnej faktury.',404);
 if(row.member_id===actor.id)fail('Nie możesz rozliczać własnego zgłoszenia.',403);
 if(input.expectedRevision!==row.revision)fail('Faktura została zmieniona. Odśwież rejestr.',409);
 return row;
}
export function changeInvoice(get,run,actor,id,input,today){
 if(!input||typeof input!=='object'||Array.isArray(input))fail('Nieprawidłowe dane.');
 if(['supplier_create','supplier_update','supplier_status'].includes(input.action))return {action:input.action,...writeSupplier(get,run,actor,id,input)};
 if(!financeWriter(actor))fail('Wymagane uprawnienie skarbnika do podejmowania decyzji.',403);
 if(input.action==='invoice_create'){
  const e=get(`SELECT e.id,e.member_id,e.status,e.department_id,ep.period_id,${effectiveCents('e')} approved FROM expenses e JOIN expense_periods ep ON ep.expense_id=e.id WHERE e.id=?`,[input.expenseId??'']);
  if(!e||e.status!=='approved')fail('Wybierz zatwierdzony wydatek.',409);
  if(e.member_id===actor.id)fail('Nie możesz rozliczać własnego zgłoszenia.',403);
  const supplier=get('SELECT * FROM suppliers WHERE id=? AND active=1',[input.supplierId??'']);
  if(!supplier)fail('Wybierz aktywnego kontrahenta.');
  const number=clean(input.number,100,'numer faktury',true),numberKey=key(number),cents=amount(input.cents);
  const issued=input.issuedDate,due=input.dueDate;
  if(!validDate(issued)||!validDate(due)||issued>today||due<issued)fail('Sprawdź datę wystawienia i termin płatności.');
  if(get('SELECT id FROM registered_invoices WHERE supplier_id=? AND number_key=? AND void_at IS NULL',[supplier.id,numberKey]))fail('Ta faktura kontrahenta jest już zarejestrowana.',409);
  if(get(invoiceCommitmentSql,[e.id]).n+cents>e.approved)fail('Suma faktur przekroczyłaby zatwierdzoną kwotę wydatku. Najpierw wykonaj odpowiednią korektę.',409);
  const documentId=input.documentId||null;
  if(documentId&&(!get("SELECT id FROM expense_documents WHERE id=? AND expense_id=? AND kind='invoice'",[documentId,e.id])||get('SELECT id FROM registered_invoices WHERE document_id=? AND void_at IS NULL',[documentId])))fail('Wybierz nieużyty dokument faktury z tego wydatku.',409);
  run('INSERT INTO registered_invoices(id,expense_id,supplier_id,supplier_name,supplier_nip,number,number_key,issued_date,due_date,cents,document_id,creator_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',[id,e.id,supplier.id,supplier.name,supplier.nip,number,numberKey,issued,due,cents,documentId,actor.id]);
  return {action:input.action,id,expenseId:e.id,departmentId:e.department_id,periodId:e.period_id,cents};
 }
 if(!['invoice_void','payment_add','payment_reverse'].includes(input.action))fail('Nieznana operacja rejestru.');
 const row=invoiceForWrite(get,actor,input);
 if(input.action==='invoice_void'){
  if(row.paid!==0)fail('Najpierw odwróć błędnie zarejestrowane płatności. Nie można anulować opłaconej faktury.',409);
  const reason=clean(input.reason,255,'uzasadnienie anulowania',true);
  run('UPDATE registered_invoices SET void_at=CURRENT_TIMESTAMP,void_by=?,void_reason=?,revision=revision+1 WHERE id=?',[actor.id,reason,row.id]);
  return {action:input.action,id:row.id,departmentId:row.department_id,cents:row.cents};
 }
 const date=input.date;
 if(!validDate(date)||date<row.issued_date||date>today)fail('Data płatności musi przypadać od wystawienia faktury do dzisiaj.');
 let cents,method,reference,reverses=null;
 if(input.action==='payment_add'){
  cents=amount(input.cents);
  if(cents>row.cents-row.paid)fail('Kwota przekracza pozostałą należność.',409);
  method=input.method;
  if(!methodNames.includes(method))fail('Wybierz sposób płatności.');
  reference=clean(input.reference??'',200,'opis płatności');
 }else{
  const payment=get('SELECT * FROM invoice_payments WHERE id=? AND invoice_id=? AND cents>0',[input.paymentId??'',row.id]);
  if(!payment||get('SELECT id FROM invoice_payments WHERE reverses_id=?',[payment.id]))fail('Płatność nie istnieje lub została już odwrócona.',409);
  if(date<payment.paid_date)fail('Data odwrócenia nie może poprzedzać płatności.');
  cents=-payment.cents;method=payment.method;reverses=payment.id;
  reference=clean(input.reason,200,'uzasadnienie odwrócenia',true);
 }
 run('INSERT INTO invoice_payments(id,invoice_id,cents,paid_date,method,reference,actor_id,reverses_id) VALUES(?,?,?,?,?,?,?,?)',[id,row.id,cents,date,method,reference,actor.id,reverses]);
 run('UPDATE registered_invoices SET revision=revision+1 WHERE id=?',[row.id]);
 return {action:input.action,id:row.id,paymentId:id,departmentId:row.department_id,cents};
}
export function invoiceSnapshot(rows,actor,result,today){
 const full=fullReader(actor),writer=financeWriter(actor),department=result.department?.id??null;
 const scope=full?'all':actor.role==='manager'?'department':'own';
 const where=full?'':actor.role==='manager'?' WHERE e.department_id=?':' WHERE e.member_id=?';
 const args=full?[]:[actor.role==='manager'?department:actor.id];
 const records=rows(`SELECT i.id,i.expense_id,i.supplier_name,i.supplier_nip,i.number,i.issued_date,i.due_date,i.cents,i.document_id,i.revision,i.void_at,i.void_reason,
 e.department_id,e.member_id,d.name department,ep.period_id,p.label period_label,${paidSql('i')} paid
 FROM registered_invoices i JOIN expenses e ON e.id=i.expense_id JOIN departments d ON d.id=e.department_id
 JOIN expense_periods ep ON ep.expense_id=e.id JOIN budget_periods p ON p.id=ep.period_id`+where+' ORDER BY i.due_date,i.id',args);
 const invoices=records.map(r=>{
  const outstanding=r.void_at?0:r.cents-r.paid;
  const status=r.void_at?'void':outstanding===0?'paid':r.due_date<today?'overdue':r.paid>0?'partial':'unpaid';
  const base={id:r.id,expense_id:r.expense_id,supplier_name:r.supplier_name,number:r.number,issued_date:r.issued_date,due_date:r.due_date,cents:r.cents,paid:r.paid,outstanding,status,department_id:r.department_id,department:r.department,period_id:r.period_id,period_label:r.period_label,revision:r.revision,canWrite:writer&&r.member_id!==actor.id&&!r.void_at};
  if(full)return {...base,supplier_nip:r.supplier_nip,void_reason:r.void_reason,document_id:actor.role==='treasurer'?r.document_id:null};
  // Keep the existing document permissions: managers never receive file identifiers
  // or payment references; ordinary employees receive only their own invoice state.
  return base;
 });
 const payments=full?rows(`SELECT p.id,p.invoice_id,p.cents,p.paid_date,p.method,p.reference,p.reverses_id,p.created_at,
 EXISTS(SELECT 1 FROM invoice_payments r WHERE r.reverses_id=p.id) reversed FROM invoice_payments p ORDER BY p.created_at,p.rowid`,[]):[];
 const suppliers=full?rows('SELECT * FROM suppliers ORDER BY active DESC,name,id',[]):undefined;
 const available=writer?rows(`SELECT e.id,e.purpose,d.name department,p.label period_label,${effectiveCents('e')}-COALESCE((SELECT SUM(i.cents) FROM registered_invoices i WHERE i.expense_id=e.id AND i.void_at IS NULL),0) available
 FROM expenses e JOIN departments d ON d.id=e.department_id JOIN expense_periods ep ON ep.expense_id=e.id JOIN budget_periods p ON p.id=ep.period_id WHERE e.status='approved' AND e.member_id<>? ORDER BY e.decided_at DESC,e.rowid DESC`,[actor.id]).filter(r=>r.available>0):[];
 const documentsByExpense=new Map((result.history||[]).map(r=>[r.id,r.documentState?.documents||[]]));
 const linked=new Set(records.filter(r=>!r.void_at&&r.document_id).map(r=>r.document_id));
 const eligible=available.map(r=>({...r,documents:(documentsByExpense.get(r.id)||[]).filter(d=>d.kind==='invoice'&&!linked.has(d.id)).map(d=>({id:d.id,name:d.name}))}));
 const events=invoices.filter(r=>r.outstanding>0).map(r=>({id:'invoice:'+r.id,source:'invoice',scope:'department',department_id:r.department_id,department_name:r.department,title:'Termin faktury '+r.number,event_date:r.due_date,event_time:'',kind:'deadline',note:'Pozostało '+(r.outstanding/100).toFixed(2).replace('.',',')+' zł · '+r.supplier_name,revision:r.revision,canEdit:false}));
 return {scope,canWrite:writer,canManageSuppliers:supplierWriter(actor),invoices,payments,suppliers,eligible,events};
}
export function invoiceNotifications(ledger,today){
 const until=new Date(today+'T00:00:00Z');until.setUTCDate(until.getUTCDate()+7);const end=until.toISOString().slice(0,10);
 const money=new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'});
 return ledger.invoices.flatMap(r=>{
  if(r.outstanding<=0||r.due_date>end)return [];
  const overdue=r.due_date<today;
  return [{key:'invoice:'+r.id+':'+r.revision+':'+(overdue?'overdue':'due'),type:'invoice',title:overdue?'Faktura po terminie':'Nadchodzi termin faktury',detail:r.number+' · '+r.supplier_name+' · '+money.format(r.outstanding/100)+' · '+r.due_date,route:'invoices',date:r.due_date}];
 });
}
export function invoiceTotals(invoices,today){
 const active=invoices.filter(r=>r.status!=='void');
 return {count:active.length,registered:active.reduce((n,r)=>n+r.cents,0),paid:active.reduce((n,r)=>n+r.paid,0),outstanding:active.reduce((n,r)=>n+r.outstanding,0),overdue:active.filter(r=>r.due_date<today).reduce((n,r)=>n+r.outstanding,0),overdueCount:active.filter(r=>r.outstanding>0&&r.due_date<today).length};
}
