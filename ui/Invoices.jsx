import React,{useState} from 'react';
import {invoiceTotals} from '../database/invoices.js';
const fmt=new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'});
const money=n=>fmt.format(n/100);
const statuses={unpaid:'Do zapłaty',partial:'Częściowo opłacona',overdue:'Po terminie',paid:'Opłacona',void:'Anulowana'};
const methods={transfer:'Przelew',card:'Karta',cash:'Gotówka',other:'Inne'};
const scopes={all:'Cała organizacja',department:'Własny dział',own:'Własne wydatki'};
const normalized=value=>String(value??'').toLocaleLowerCase('pl');
function cents(value){
 const raw=String(value).trim().replace(',','.');
 if(!/^\d{1,9}(\.\d{1,2})?$/.test(raw))throw new Error('Podaj kwotę w złotych, maksymalnie dwa miejsca po przecinku.');
 const [z,g='']=raw.split('.');
 return Number(z)*100+Number(g.padEnd(2,'0'));
}
function useOperation(save){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function apply(input,after,text){
  setBusy(true);setMessage('');
  try{await save(input);after?.();setMessage(text||'Zapisano zmiany.');}
  catch(error){setMessage(error.message||'Nie udało się zapisać.');}
  finally{setBusy(false);}
 }
 return {busy,message,apply,setMessage};
}
export function Suppliers({ledger,save}){
 const [query,setQuery]=useState(''),[edit,setEdit]=useState(null),[includeInactive,setIncludeInactive]=useState(false),[limit,setLimit]=useState(25);
 const {busy,message,apply}=useOperation(save);
 const suppliers=(ledger.suppliers||[]).filter(s=>(includeInactive||s.active)&&[s.name,s.nip,s.address,s.email,s.phone].some(v=>normalized(v).includes(normalized(query))));
 function submit(e){
  e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));
  apply({action:edit.id?'supplier_update':'supplier_create',...(edit.id?{id:edit.id,expectedRevision:edit.revision}:{}),...values},()=>setEdit(null),'Zapisano kontrahenta.');
 }
 return <section className="request-form" aria-label="Baza kontrahentów"><div className="tool-heading"><h2>Kontrahenci</h2>{ledger.canManageSuppliers&&<button type="button" onClick={()=>setEdit({})} disabled={busy}>Dodaj kontrahenta</button>}</div>
 <p>Dane dostawców i usługodawców. Zmiana danych kontrahenta nie zmienia już zarejestrowanych faktur.</p>
 {edit&&<form key={edit.id||'new'} className="event-form" onSubmit={submit}><h3>{edit.id?'Edytuj kontrahenta':'Nowy kontrahent'}</h3>
 <label>Nazwa kontrahenta<input name="name" required maxLength="120" defaultValue={edit.name||''}/></label>
 <label>NIP<input name="nip" inputMode="numeric" maxLength="20" defaultValue={edit.nip||''}/></label>
 <label>Adres kontrahenta<input name="address" maxLength="200" defaultValue={edit.address||''}/></label>
 <label>E-mail kontrahenta<input type="email" name="email" maxLength="254" defaultValue={edit.email||''}/></label>
 <label>Telefon kontrahenta<input type="tel" name="phone" maxLength="40" defaultValue={edit.phone||''}/></label>
 <button disabled={busy}>Zapisz kontrahenta</button><button type="button" className="secondary" disabled={busy} onClick={()=>setEdit(null)}>Anuluj edycję</button></form>}
 <div className="history-filters"><label>Szukaj kontrahenta<input type="search" value={query} onChange={e=>{setQuery(e.target.value);setLimit(25);}} placeholder="Nazwa, NIP, adres…"/></label>
 <label className="supplier-inactive"><input type="checkbox" checked={includeInactive} onChange={e=>setIncludeInactive(e.target.checked)}/> Pokaż nieaktywnych</label></div>
 <p role="status">{message}</p>
 {suppliers.length?<ul className="supplier-list">{suppliers.slice(0,limit).map(s=><li key={s.id}><div><strong>{s.name}</strong><small>{s.active?'Aktywny':'Nieaktywny'}{s.nip?' · NIP '+s.nip:''}</small>{s.address&&<p>{s.address}</p>}{(s.email||s.phone)&&<p>{[s.email,s.phone].filter(Boolean).join(' · ')}</p>}</div>
 {ledger.canManageSuppliers&&<div className="tool-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setEdit(s)}>Edytuj</button><button type="button" className="secondary" disabled={busy} onClick={()=>apply({action:'supplier_status',id:s.id,expectedRevision:s.revision,active:!s.active},()=>setEdit(null),s.active?'Dezaktywowano kontrahenta.':'Aktywowano kontrahenta.')}>{s.active?'Dezaktywuj':'Aktywuj'}</button></div>}</li>)}</ul>:<p>Brak kontrahentów w wybranym zakresie.</p>}
 {suppliers.length>limit&&<button type="button" className="secondary" onClick={()=>setLimit(n=>n+25)}>Pokaż więcej</button>}</section>;
}
export function InvoiceMetrics({totals}){
 return <div className="analytics-metrics">{[['Aktywne faktury',String(totals.count)],['Wartość faktur',money(totals.registered)],['Zarejestrowane płatności netto',money(totals.paid)],['Do zapłaty',money(totals.outstanding)],['Po terminie',money(totals.overdue)]].map(([label,value])=><div key={label} className={'analytics-metric'+(label==='Po terminie'&&totals.overdue>0?' at-risk':'')}><small>{label}</small><strong>{value}</strong></div>)}</div>;
}
function CreateInvoice({ledger,today,apply,busy,close}){
 const [expenseId,setExpense]=useState(ledger.eligible[0]?.id||''),[error,setError]=useState('');
 const selected=ledger.eligible.find(r=>r.id===expenseId);
 function submit(e){
  e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget));
  try{const value=cents(v.amount);setError('');apply({action:'invoice_create',expenseId,supplierId:v.supplierId,number:v.number,cents:value,issuedDate:v.issuedDate,dueDate:v.dueDate,documentId:v.documentId||null},close,'Zarejestrowano fakturę.');}catch(error){setError(error.message);}
 }
 return <form className="event-form" onSubmit={submit}><h3>Nowa faktura</h3>
 <label className="wide-field">Zatwierdzony wydatek<select required value={expenseId} onChange={e=>setExpense(e.target.value)}>{ledger.eligible.map(r=><option key={r.id} value={r.id}>{r.purpose} · {r.department} · {r.period_label} · pozostało {money(r.available)}</option>)}</select></label>
 <label>Kontrahent faktury<select required name="supplierId">{ledger.suppliers.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
 <label>Numer faktury<input required maxLength="100" name="number"/></label>
 <label>Kwota faktury (zł)<input required inputMode="decimal" name="amount" key={expenseId} defaultValue={selected?(selected.available/100).toFixed(2):''}/></label>
 <label>Data wystawienia<input required type="date" name="issuedDate" max={today} defaultValue={today}/></label>
 <label>Termin płatności<input required type="date" name="dueDate" defaultValue={today}/></label>
 <label>Dokument faktury (opcjonalnie)<select key={'doc-'+expenseId} name="documentId"><option value="">Bez załącznika</option>{(selected?.documents||[]).map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
 <p className="wide-field">Pozostała kwota do zarejestrowania: {money(selected?.available||0)}. Faktura nie zwiększy zatwierdzonych wydatków.</p>
 {error&&<p role="alert" className="wide-field">{error}</p>}
 <button disabled={busy||!selected}>Zapisz fakturę</button><button type="button" className="secondary" disabled={busy} onClick={close}>Anuluj</button></form>;
}
function InvoiceOperation({row,operation,today,apply,close,busy,payment}){
 const [error,setError]=useState('');
 function submit(e){
  e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget));
  try{
   const base={action:operation,id:row.id,expectedRevision:row.revision};
   const input=operation==='payment_add'?{...base,cents:cents(v.amount),date:v.date,method:v.method,reference:v.reference}:operation==='payment_reverse'?{...base,paymentId:payment.id,date:v.date,reason:v.reason}:{...base,reason:v.reason};
   setError('');apply(input,close,operation==='payment_add'?'Zarejestrowano płatność.':operation==='payment_reverse'?'Odwrócono zapis płatności.':'Anulowano fakturę.');
  }catch(error){setError(error.message);}
 }
 return <form className="event-form" onSubmit={submit}><h3>{operation==='payment_add'?'Rejestracja płatności':operation==='payment_reverse'?'Odwrócenie zapisu płatności':'Anulowanie faktury'} · {row.number}</h3>
 {operation==='payment_add'?<><label>Kwota płatności (zł)<input name="amount" inputMode="decimal" required defaultValue={(row.outstanding/100).toFixed(2)}/></label>
 <label>Sposób płatności<select name="method">{Object.entries(methods).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 <label>Opis lub identyfikator płatności<input name="reference" maxLength="200"/></label>
 <p className="wide-field">Zapis potwierdza wprowadzenie informacji przez skarbnika. Nie wykonuje przelewu.</p></>:<><label className="wide-field">Uzasadnienie<input name="reason" required maxLength={operation==='invoice_void'?255:200}/></label><p className="wide-field">{operation==='payment_reverse'?'Odwrócenie koryguje błędny zapis w rejestrze, nie powoduje zwrotu pieniędzy. Kwota: '+money(payment.cents):'Faktura pozostanie w historii jako anulowana. Operacja jest nieodwracalna.'}</p></>}
 {operation!=='invoice_void'&&<label>Data {operation==='payment_reverse'?'odwrócenia':'płatności'}<input type="date" name="date" required min={payment?.paid_date||row.issued_date} max={today} defaultValue={today}/></label>}
 {error&&<p role="alert" className="wide-field">{error}</p>}
 <button disabled={busy}>{operation==='payment_add'?'Zapisz płatność':operation==='payment_reverse'?'Potwierdź odwrócenie':'Potwierdź anulowanie faktury'}</button><button type="button" className="secondary" disabled={busy} onClick={close}>Anuluj operację</button></form>;
}
export function Invoices({data,save,navigate,openDocument}){
 const ledger=data.ledger,today=data.calendarToday;
 const [query,setQuery]=useState(''),[status,setStatus]=useState(''),[period,setPeriod]=useState(''),[department,setDepartment]=useState(''),[create,setCreate]=useState(false),[expanded,setExpanded]=useState(null),[operation,setOperation]=useState(null),[limit,setLimit]=useState(25);
 const {busy,message,apply,setMessage}=useOperation(save);
 const departments=[...new Map(ledger.invoices.map(r=>[r.department_id,r.department])).entries()];
 const periods=[...new Map(ledger.invoices.map(r=>[r.period_id,r.period_label])).entries()];
 const rows=ledger.invoices.filter(r=>(!period||r.period_id===period)&&(!department||r.department_id===department)&&(!status||r.status===status)&&[r.number,r.supplier_name,r.department].some(v=>normalized(v).includes(normalized(query))));
 const totals=invoiceTotals(rows,today),suppliers=(ledger.suppliers||[]).filter(s=>s.active);
 return <><section className="request-form" aria-label="Rejestr faktur i płatności"><div className="tool-heading"><h2>Rejestr faktur</h2>{ledger.canWrite&&<button type="button" disabled={busy||!ledger.eligible.length||!suppliers.length} onClick={()=>{setCreate(true);setOperation(null);}}>Dodaj fakturę</button>}</div>
 <p>Zakres: {scopes[ledger.scope]}. Płatności są rejestrem informacji, a nie przelewami bankowymi. Faktury są powiązane z zatwierdzonymi wydatkami.</p>
 {ledger.canWrite&&!suppliers.length&&<p className="role-notice">Najpierw dodaj aktywnego kontrahenta. {ledger.canManageSuppliers?<button className="secondary" type="button" onClick={()=>navigate('suppliers')}>Otwórz kontrahentów</button>:<span>Skontaktuj się z administratorem.</span>}</p>}
 {ledger.canWrite&&!ledger.eligible.length&&<p>Nie ma zatwierdzonych wydatków z kwotą dostępną do rejestracji faktury.</p>}
 {create&&<CreateInvoice ledger={ledger} today={today} apply={apply} busy={busy} close={()=>setCreate(false)}/>}
 <div className="history-filters"><label>Szukaj faktury<input type="search" value={query} onChange={e=>{setQuery(e.target.value);setLimit(25);}} placeholder="Numer, kontrahent, dział…"/></label>
 <label>Status faktury<select value={status} onChange={e=>{setStatus(e.target.value);setLimit(25);}}><option value="">Wszystkie statusy</option>{Object.entries(statuses).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 <label>Okres faktury<select value={period} onChange={e=>{setPeriod(e.target.value);setLimit(25);}}><option value="">Wszystkie okresy</option>{periods.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
 <label>Dział faktury<select value={department} onChange={e=>{setDepartment(e.target.value);setLimit(25);}}><option value="">Wszystkie dostępne działy</option>{departments.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label></div>
 <InvoiceMetrics totals={totals}/><p role="status">{message}</p>
 {rows.length?<div className="invoice-list">{rows.slice(0,limit).map(row=>{
 const payments=ledger.payments.filter(p=>p.invoice_id===row.id);
 return <article className="invoice-card" key={row.id}><div className="invoice-heading"><div><strong>{row.number}</strong><small>{row.supplier_name} · {row.department} · {row.period_label}</small></div><span className={'invoice-status '+row.status}>{statuses[row.status]}</span></div>
 <dl className="audit-facts">{[['Wystawiono',row.issued_date],['Termin płatności',row.due_date],['Kwota faktury',money(row.cents)],['Zarejestrowano',money(row.paid)],['Pozostało',money(row.outstanding)]].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
 {row.void_reason&&<p>Uzasadnienie anulowania: {row.void_reason}</p>}
 <div className="tool-actions invoice-actions">{row.document_id&&<button type="button" className="secondary" disabled={busy} onClick={async()=>{try{await openDocument(row.document_id);}catch(error){setMessage(error.message);}}}>Pobierz dokument faktury</button>}
 {(ledger.scope==='all'||row.canWrite)&&<button type="button" className="secondary" aria-expanded={expanded===row.id} onClick={()=>{setExpanded(expanded===row.id?null:row.id);setOperation(null);}}>Historia płatności</button>}
 {row.canWrite&&row.outstanding>0&&<button type="button" disabled={busy} onClick={()=>{setCreate(false);setOperation({id:row.id,kind:'payment_add'});}}>Zarejestruj płatność</button>}
 {row.canWrite&&row.paid===0&&<button type="button" className="secondary" disabled={busy} onClick={()=>{setCreate(false);setOperation({id:row.id,kind:'invoice_void'});}}>Anuluj fakturę</button>}</div>
 {expanded===row.id&&<div className="invoice-payments"><h3>Historia płatności</h3>{payments.length?<ul>{payments.map(p=><li key={p.id}><div><strong>{money(p.cents)}</strong><small>{p.paid_date} · {methods[p.method]}{p.reverses_id?' · Odwrócenie':p.reversed?' · Odwrócono':''}</small>{p.reference&&<p>{p.reference}</p>}</div>{row.canWrite&&p.cents>0&&!p.reversed&&<button className="secondary" type="button" disabled={busy} onClick={()=>{setCreate(false);setOperation({id:row.id,kind:'payment_reverse',payment:p});}}>Odwróć zapis</button>}</li>)}</ul>:<p>Brak zarejestrowanych płatności.</p>}</div>}
 {operation?.id===row.id&&<InvoiceOperation key={row.id+'-'+operation.kind+'-'+(operation.payment?.id||'')} row={row} operation={operation.kind} payment={operation.payment} today={today} apply={apply} close={()=>setOperation(null)} busy={busy}/>}</article>;
 })}</div>:<p>Brak faktur pasujących do filtrów.</p>}
 {rows.length>limit&&<button type="button" className="secondary" onClick={()=>setLimit(n=>n+25)}>Pokaż więcej faktur</button>}</section></>;
}
