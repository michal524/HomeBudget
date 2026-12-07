import {AccessWorkflow,RegistrationFields} from './ui/AccessWorkflow.jsx';
import { ModuleAccess } from './ui/ModuleAccess.jsx';
import { canModule } from './database/modules.js';
import { MailSecurity } from './ui/MailSecurity.jsx';
import { Today } from './ui/Today.jsx';
import { AccessibilitySettings, useAccessibility } from './ui/Accessibility.jsx';
import { AppearanceSettings, useAppearance } from './ui/Appearance.jsx';
import { Analytics } from './ui/Analytics.jsx';
import { Invoices, Suppliers } from './ui/Invoices.jsx';
import { EventCalendar, UpcomingEvents, Notifications, Profile } from './ui/WorkspaceTools.jsx';
import { organizationView, auditFacts } from './ui/organization.js';
import { maxDocumentBytes } from './database/documents.js';
import React, { useEffect, useState } from 'react';
import {AuthPassword} from './ui/AuthFields.jsx';
const brandName='Budżet Twojej Organizacji';
import { createRoot } from 'react-dom/client';
import { Invitations, DemoEntry } from './demo-entry.jsx';
import { leaveDemo, issueDemoReset, resetDemoPassword, createDemoAccount, changeDemoPassword } from './database/demo-accounts.js';
import { localClub } from './database/local-club.js';

const local = typeof DEVICE_BUDGET !== 'undefined' && DEVICE_BUDGET;
const installed = typeof LOCAL_INSTALLATION !== 'undefined' && LOCAL_INSTALLATION;
const currency = new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'PLN' });
const money = cents => currency.format(cents / 100);
const statuses = { pending:'Oczekujące', approved:'Zatwierdzone', rejected:'Odrzucone' };

async function api(path = '', input) {
  const options = input ? { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(input) } : {};
  const response = await fetch('/api/club' + path, options);
  if (response.status === 401 && !input) return null;
  if (response.status === 204) return null;
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Nie udało się wykonać operacji.');
  return result;
}

export function ResetForm({ reset, close, sendReset }) {
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (values.get('password') !== values.get('repeat')) { setMessage('Hasła muszą być identyczne.'); return; }
    setBusy(true);
    try { await reset(values.get('token').trim(),values.get('password')); close('Hasło zmienione. Zaloguj się ponownie.'); }
    catch(error) { setMessage(error.message); } finally { setBusy(false); }
  }
  async function send(event){
    event.preventDefault();setBusy(true);setMessage('');
    try{const result=await sendReset(Object.fromEntries(new FormData(event.currentTarget)));setMessage(result.message);}
    catch(error){setMessage(error.message);}finally{setBusy(false);}
  }
  return <section className="account"><h2>Odzyskiwanie dostępu</h2>
    {sendReset&&<><p>Podaj login i zweryfikowany adres bezpieczeństwa. Jeżeli są prawidłowe, otrzymasz kod pocztą.</p><form onSubmit={send}><label>Login do odzyskania<input name="login" autoComplete="username" required maxLength="48"/></label><label>Zweryfikowany e-mail<input name="email" type="email" autoComplete="email" required maxLength="254"/></label><button disabled={busy}>Wyślij kod resetowania</button></form><hr/></>}
    <p>Wpisz kod otrzymany pocztą lub awaryjnie od administratora (ważny 15 minut).</p>
    <form onSubmit={submit}><label>Kod resetowania<input name="token" autoComplete="off" required minLength="64" maxLength="64"/></label>
      <label>Nowe hasło<input name="password" type="password" autoComplete="new-password" required minLength="8" maxLength="128"/></label>
      <label>Powtórz hasło<input name="repeat" type="password" autoComplete="new-password" required minLength="8" maxLength="128"/></label>
      <button disabled={busy}>Zmień hasło</button></form>
    <button className="secondary" disabled={busy} onClick={()=>close('')}>Wróć do logowania</button><p role="status">{message}</p></section>;
}
const registrationDepartments=()=>api('/registration-departments');
function Account({ signIn, recover, notice }) {
  const [register,setRegister] = useState(false);
  const [challenge,setChallenge]=useState(null),[useRecovery,setUseRecovery]=useState(false);
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try { const result=await api(register ? '/register' : '/login', values);if(result.mailChallenge){setChallenge(result);setUseRecovery(!result.sent);setMessage('');}else signIn(result); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function confirm(event){event.preventDefault();setBusy(true);setMessage('');try{const code=new FormData(event.currentTarget).get('code').trim();signIn(await api('/login-code',{challenge:challenge.challenge,code,recovery:useRecovery}));}catch(error){setMessage(error.message);}finally{setBusy(false);}}
  if(challenge)return <section className="account"><h2>Dodatkowa weryfikacja logowania</h2><p>{challenge.sent?'Kod wysłano na zweryfikowany adres bezpieczeństwa.':'Nie udało się wysłać kodu. Użyj wcześniej zapisanego kodu awaryjnego.'}</p><p>Kod e-mail jest ważny 5 minut. Maksymalnie 5 prób.</p><form onSubmit={confirm}><label>{useRecovery?'Kod awaryjny':'Kod z e-maila'}<input key={String(useRecovery)} name="code" autoComplete="one-time-code" inputMode={useRecovery?'text':'numeric'} pattern={useRecovery?'[a-f0-9]{32}':'[0-9]{8}'} maxLength={useRecovery?32:8} required/></label><button disabled={busy}>Zweryfikuj i zaloguj się</button></form><div className="tool-actions"><button className="secondary" disabled={busy} onClick={()=>{setUseRecovery(!useRecovery);setMessage('');}}>{useRecovery?'Użyj kodu e-mail':'Użyj kodu awaryjnego'}</button><button className="secondary" disabled={busy} onClick={()=>{setChallenge(null);setMessage('');}}>Wróć do logowania</button></div><p role="alert">{message}</p></section>;
  return <section className={'account auth-account '+(register?'auth-register':'auth-login')}><div className="auth-intro"><span className="auth-kicker">{register?'Rejestracja':'Logowanie'}</span><h2>{register ? 'Nowe konto pracownika' : 'Zaloguj się do organizacji'}</h2><p>{register?'Uzupełnij dane i wybierz swój dział.':'Wprowadź dane swojego konta, aby otworzyć panel.'}</p></div>
    <form className="auth-form" onSubmit={submit}><label>Login<input autoComplete="username" required minLength="3" maxLength="48" name="login"/></label>
    <AuthPassword key={String(register)} register={register}/>
    {register&&<RegistrationFields load={registrationDepartments}/>}
    <button disabled={busy}>{register ? 'Utwórz konto' : 'Zaloguj się'}</button></form>
    <div className="auth-links"><span>{register?'Masz już konto?':'Nie masz jeszcze konta?'}</span><button type="button" className="secondary auth-link" disabled={busy} onClick={()=>{setRegister(!register);setMessage('');}}> {register ? 'Mam już konto' : 'Załóż konto'}</button></div>
    {!register&&<button type="button" className="secondary auth-recover" onClick={recover}>Nie pamiętam hasła</button>}
    <p className="auth-message" role="status">{message || (!register?notice:'')}</p></section>;
}

function Budget({ data, save, documents, summaryOnly=false }) {
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const dept = data.department;
  const [categoryId,setCategoryId]=useState('uncategorized');
  const categoryLimit=data.categoryTotals?.find(row=>row.period_id===data.period.id&&row.department_id===dept?.id&&row.category_id===categoryId);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const purpose = form.elements.purpose.value.trim();
    if (!purpose) { setMessage('Wpisz cel zakupu.'); return; }
    setBusy(true);
    try {
      await save({ purpose,cents:Math.round(form.elements.amount.valueAsNumber * 100),expectedPeriod:data.period.id,categoryId });
      form.reset();
      setMessage('Zgłoszenie zapisane. Oczekuje na decyzję skarbnika.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <>{dept ? <><h2>{dept.name}</h2><section id="faculty-balance" tabIndex={-1} className="metrics club-metrics" aria-label="Budżet działu">
    {[['Dostępne środki',dept.budget_cents-dept.spent],['Budżet działu',dept.budget_cents],
      ['Zatwierdzone wydatki',dept.spent],['Oczekuje na decyzję',dept.pending]].map(([label,amount])=>
      <article key={label}><h2>{label}</h2><b>{money(amount)}</b></article>)}</section>
    {!summaryOnly&&data.permissions?.submit_expenses ? <section id="new-expense" tabIndex={-1} className="request-form"><h2>Zgłoś wydatek</h2><form onSubmit={submit}>
      <label>Cel zakupu<input name="purpose" placeholder="np. materiały do pracowni" required maxLength="255"/></label>
      <label>Kategoria wydatku<select name="categoryId" value={categoryId} onChange={event=>setCategoryId(event.target.value)}>{data.categories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
      <label>Kwota (zł)<input name="amount" type="number" step=".01" min=".01" max="999999999.99" required/></label>
      <button disabled={busy}>Wyślij zgłoszenie</button></form><p>{categoryLimit?.limit_cents!=null?'Pozostały limit kategorii: '+money(categoryLimit.limit_cents-categoryLimit.spent):'Brak dodatkowego limitu kategorii. Obowiązuje budżet działu.'}</p><p role="status">{message}</p></section> : !data.permissions?.submit_expenses ? <p role="status">Nie masz uprawnienia do zgłaszania wydatków. Możesz nadal przeglądać swoje zgłoszenia.</p>:null}</> :
    <p>Administrator musi przypisać Twoje konto do działu. Po przypisaniu odśwież stronę.</p>}
    {!summaryOnly&&<section id="my-expenses" tabIndex={-1} className="expense-list"><h2>Moje zgłoszenia</h2>{data.requests.length ? <ul>{data.requests.map(row=>
      <li className="expense-item" key={row.id}><div><strong>{row.purpose}</strong><small>{row.department} · <span className={"expense-status "+row.status}>{statuses[row.status]}</span> · {row.period_label} · {row.category}</small>
      {row.reason && <small>Powód odrzucenia: {row.reason}</small>}{row.correction_revision>0 && <small>Po korekcie · pierwotnie {money(row.original_cents)}</small>}</div><b>{money(row.cents)}</b><ExpenseDocuments row={row} actions={documents}/></li>)}</ul> :
      <p>Nie masz jeszcze zgłoszeń.</p>}</section>}</>;
}

const decisionDate = new Intl.DateTimeFormat('pl-PL',{dateStyle:'medium',timeStyle:'short'});

function BudgetChart({ budgets }) {
  const maximum = budgets.reduce((max, row) => Math.max(max, row.budget_cents), 0);
  return <section id="budget-chart" tabIndex={-1} className="request-form budget-chart" aria-labelledby="budget-chart-title">
    <h2 id="budget-chart-title">Wykorzystanie budżetów</h2>
    <p>Kwota wydana obejmuje zatwierdzone wydatki. Długość całego paska odpowiada budżetowi działu.</p>
    <ul>{budgets.map(row => {
      const remaining = row.budget_cents - row.spent;
      const width = cents => maximum ? (100 * cents / maximum) + '%' : '0%';
      return <li key={row.id}><strong>{row.name}</strong>
        <div className="budget-track" aria-hidden="true">
          <span className="spent-segment" style={{width:width(row.spent)}}/>
          <span className="remaining-segment" style={{width:width(remaining)}}/>
        </div>
        <div className="budget-values"><span>Wydano <b>{money(row.spent)}</b></span>
          <span>Pozostało <b>{money(remaining)}</b></span></div>
      </li>;
    })}</ul>
  </section>;
}
function TreasuryReport({ budgets, history, correctionData, correct, documents, view='all' }) {
  const [department,setDepartment] = useState('');
  const [status,setStatus] = useState('');
  const [period,setPeriod] = useState('');
  const [category,setCategory]=useState('');
  const categories=Array.from(new Map((history||[]).map(row=>[row.category_id,row.category])).entries());
  const periods=Array.from(new Map((history||[]).map(row=>[row.period_id,row.period_label])).entries());
  const departments = budgets ?? Array.from(new Map((history || []).map(row=>[row.department_id,{id:row.department_id,name:row.department}])).values());
  const visible = (history || []).filter(row => (!department || row.department_id===department) && (!status || row.status===status) && (!period || row.period_id===period) && (!category || row.category_id===category));
  return <>{budgets && view!=='history' && <section id="budget-report" tabIndex={-1} className="request-form treasury-budgets"><h2>Budżety działów</h2>
    <div className="budget-scroll" tabIndex="0" role="region" aria-label="Zestawienie budżetów działów">
      <table><caption className="sr-only">Budżety działów w aktywnym okresie</caption><thead><tr>{['Dział','Budżet','Zatwierdzone','Oczekujące','Dostępne środki'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{budgets.map(d=><tr key={d.id}><th scope="row">{d.name}</th><td>{money(d.budget_cents)}</td><td>{money(d.spent)}</td>
        <td>{money(d.pending)}</td><td><strong>{money(d.budget_cents-d.spent)}</strong></td></tr>)}</tbody></table>
    </div></section>}
    {history && view!=='budgets' && <section id="decision-history" tabIndex={-1} className="request-form expense-list" aria-label="Historia decyzji"><h2>Historia decyzji</h2>
      <div className="history-filters"><label>Dział w historii<select aria-label="Dział w historii" value={department} onChange={e=>setDepartment(e.target.value)}>
        <option value="">Wszystkie działy</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Status decyzji<select aria-label="Status decyzji" value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="">Wszystkie decyzje</option><option value="approved">Zatwierdzone</option><option value="rejected">Odrzucone</option></select></label>
      <label>Okres decyzji<select value={period} onChange={e=>setPeriod(e.target.value)}><option value="">Wszystkie okresy</option>{periods.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <label>Kategoria w historii<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Wszystkie kategorie</option>{categories.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label></div>
      {visible.length ? <ul>{visible.map(row=><li className="expense-item" key={row.id}><div><strong>{row.purpose}</strong>
        <small>{row.department} · {row.employee} · {row.period_label} · {row.category}</small><small><span className={"expense-status "+row.status}>{statuses[row.status]}</span> · {decisionDate.format(new Date(row.decided_at.replace(' ','T')+'Z'))} · {row.reviewer}</small>
        {row.reason && <small>Powód odrzucenia: {row.reason}</small>}{row.correction_revision>0 && <small>Po korekcie · pierwotnie {money(row.original_cents)}</small>}</div><b>{money(row.cents)}</b>
        <ExpenseDocuments row={row} actions={documents}/>
        {correct && correctionData.permissions.decide_expenses && row.status==='approved' && row.period_id===correctionData.period.id && row.member_id!==correctionData.id && <CorrectionForm key={row.id+'-'+row.correction_revision} row={row} save={correct}/>}</li>)}</ul> :
        <p>Brak decyzji dla wybranych filtrów.</p>}
    </section>}</>;
}
function Treasury({ data, decide, correct, documents }) {
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  async function submit(event,row) {
    event.preventDefault();
    const form = event.currentTarget;
    const status = event.nativeEvent.submitter?.value;
    const reason = form.elements.reason.value.trim();
    if (status === 'rejected' && !reason) { setMessage('Podaj powód odrzucenia.'); return; }
    setBusy(true);
    try { await decide(row.id,{status,reason}); setMessage('Zapisano decyzję.'); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <>{data.permissions?.decide_expenses ? <section id="decision-queue" tabIndex={-1} className="decision-queue"><h2>Zgłoszenia do decyzji</h2>
    {!data.queue.length && <p>Brak oczekujących zgłoszeń.</p>}
    {data.queue.map(row=><section className="request-form decision-card" key={row.id}><h3>{row.purpose}</h3>
      <p>{row.employee} · {row.department} · {row.category}</p><p>Kwota <b>{money(row.cents)}</b> · Dostępne {money(row.available)} · Po zatwierdzeniu {money(row.available-row.cents)}</p>
      <p>{row.category_available==null?'Brak dodatkowego limitu kategorii':'Pozostały limit kategorii: '+money(row.category_available)}</p>
      <ExpenseDocuments row={row} actions={documents}/>
      <form onSubmit={e=>submit(e,row)}><label>Powód odrzucenia<input name="reason" maxLength="255"/></label>
      <button value="approved" disabled={busy || row.member_id===data.id || row.cents > row.available || (row.category_available!=null && row.cents>row.category_available)}>Zatwierdź</button>
      <button className="secondary reject-action" value="rejected" disabled={busy || row.member_id===data.id}>Odrzuć</button></form>{row.member_id===data.id && <p>Własne zgłoszenie musi rozpatrzyć inny skarbnik.</p>}</section>)}
    <p role="status">{message}</p></section> : <p role="status">Tryb tylko do odczytu. Nie masz uprawnienia do podejmowania decyzji.</p>}</>;
}

const roles = {member:'Pracownik',treasurer:'Skarbnik',admin:'Administrator',manager:'Kierownik działu'};

function CreateUser({departments,create}) {
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [password,setPassword]=useState(''),[show,setShow]=useState(false),[role,setRole]=useState('member');
  function generate(){setPassword(Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''));setShow(true);}
  async function submit(event){
    event.preventDefault();const form=event.currentTarget,values=Object.fromEntries(new FormData(form));
    setBusy(true);setMessage('');
    try{await create({...values,departmentId:values.departmentId||null});form.reset();setPassword('');setShow(false);setRole('member');setMessage('Utworzono konto '+values.login+'. Wymagana zmiana hasła przy pierwszym logowaniu.');setOpen(false);}
    catch(error){setMessage(error.message);}finally{setBusy(false);}
  }
  return <section id="create-user" tabIndex={-1} className="request-form create-user"><h2>Dodaj użytkownika</h2><p>Utwórz konto bez zaproszenia i przekaż login oraz hasło tymczasowe bezpiecznym kanałem. Zapisane hasło nie będzie możliwe do odczytania.</p>
    {!open?<button onClick={()=>{setOpen(true);setMessage('');}}>Dodaj konto</button>:<form onSubmit={submit}>
      <label>Login nowego konta<input name="login" autoComplete="off" required minLength="3" maxLength="48"/></label>
      <label>Imię nowego użytkownika<input name="first_name" maxLength="80"/></label>
      <label>Nazwisko nowego użytkownika<input name="last_name" maxLength="100"/></label>
      <label>E-mail nowego użytkownika<input name="email" type="email" maxLength="254"/></label>
      <label>Funkcja służbowa nowego użytkownika<input name="job_title" maxLength="120"/></label>
      <label>Rola nowego konta<select name="role" value={role} onChange={e=>setRole(e.target.value)}>{Object.entries(roles).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      <label>Dział nowego konta<select name="departmentId" required={role==='member'||role==='manager'} defaultValue=""><option value="">Bez przypisania</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Hasło tymczasowe<input name="password" type={show?'text':'password'} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} minLength="12" maxLength="128" required/></label>
      <button type="button" className="secondary" disabled={busy} onClick={generate}>Wygeneruj hasło</button>
      <button type="button" className="secondary" disabled={busy} onClick={()=>setShow(!show)}>{show?'Ukryj hasło':'Pokaż hasło'}</button>
      <small>Minimum 12 znaków. Zmiana hasła przy pierwszym logowaniu jest obowiązkowa.</small>
      <button disabled={busy}>Utwórz konto użytkownika</button><button type="button" className="secondary" disabled={busy} onClick={()=>{setOpen(false);setPassword('');setShow(false);setRole('member');setMessage('');}}>Anuluj dodawanie</button>
    </form>}<p role="status">{message}</p></section>;
}
function FirstPassword({change,logout}) {
  const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
  async function submit(event){
    event.preventDefault();const values=Object.fromEntries(new FormData(event.currentTarget));
    if(values.newPassword!==values.repeat){setMessage('Hasła muszą być identyczne.');return;}
    setBusy(true);setMessage('');
    try{await change({currentPassword:values.currentPassword,newPassword:values.newPassword});}
    catch(error){setMessage(error.message);}finally{setBusy(false);}
  }
  return <section className="account"><h2>Ustaw własne hasło</h2><p>Administrator utworzył konto z hasłem tymczasowym. Przed dostępem do budżetu musisz ustawić własne hasło (minimum 12 znaków).</p>
    <form onSubmit={submit}><label>Dotychczasowe hasło<input name="currentPassword" type="password" autoComplete="current-password" required maxLength="128"/></label>
      <label>Nowe hasło<input name="newPassword" type="password" autoComplete="new-password" required minLength="12" maxLength="128"/></label>
      <label>Powtórz hasło<input name="repeat" type="password" autoComplete="new-password" required minLength="12" maxLength="128"/></label>
      <button disabled={busy}>Zapisz nowe hasło</button></form>
    <p role="status">{message}</p></section>;
}
function Users({ data, update, changeStatus, reset, saveModules }) {
  const [resetCode,setResetCode] = useState('');
  const [confirm,setConfirm] = useState(null);
  const [query,setQuery] = useState('');
  const [editing,setEditing] = useState(null);
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const department = id => data.departments.find(d=>d.id === id)?.name || 'Bez przypisania';
  const visible = data.users.filter(user=>
    [user.login,user.alias,user.first_name,user.last_name,user.job_title,user.email,department(user.department_id),department(user.declared_department_id),roles[user.role]].join(' ').toLocaleLowerCase('pl').includes(query.trim().toLocaleLowerCase('pl')));
  async function submit(event,user) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try { await update(user.id,{departmentId:values.departmentId || null,role:values.role || user.role,profile:{first_name:values.first_name,last_name:values.last_name,email:values.email,job_title:values.job_title,view_budgets:values.budgetScope === 'all',view_history:values.historyScope === 'all'},permissions:{department_budgets:values.budgetScope === 'department',department_history:values.historyScope === 'department',submit_expenses:values.submit_expenses === 'on',decide_expenses:values.decide_expenses === 'on'}}); setEditing(null); setMessage('Zapisano zmiany dla konta '+user.login+'.'); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  async function manage(user,action) {
    setBusy(true); setMessage(''); setResetCode('');
    try {
      if (action === 'reset'||action==='reset-email') { const result=await reset(user.id,action==='reset-email');setResetCode(result.token||'');setMessage(result.sent?'Wysłano kod resetowania pocztą.':'Wygenerowano kod dla '+user.login+'.'); }
      else { await changeStatus(user.id,!user.blocked); setMessage(user.blocked?'Odblokowano konto.':'Zablokowano konto i zakończono jego sesje.'); }
      setConfirm(null);
    } catch(error) { setMessage(error.message); } finally { setBusy(false); }
  }
  const time = value => value ? decisionDate.format(new Date(value.replace(' ','T')+'Z')) : 'Brak danych';
  return <section id="users" tabIndex={-1} className="directory"><div className="directory-head"><h2>Użytkownicy <span>{data.users.length}</span></h2>
    <label className="search"><span className="sr-only">Szukaj użytkownika</span><input type="search" placeholder="Szukaj użytkownika…" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
    <ul className="people">{visible.map(user=><li key={user.id}>
      <div className="person"><span className={'avatar '+user.role} aria-hidden="true">{user.login.slice(0,2).toLocaleUpperCase('pl')}</span>
      <div><strong>{[user.first_name,user.last_name].filter(Boolean).join(' ') || user.login}</strong>{(user.first_name || user.last_name) && <small>{user.login}</small>}{user.job_title && <small>{user.job_title}</small>}<small><span className={"account-state "+(user.blocked?"blocked":"enabled")}>{user.blocked ? 'Zablokowane' : 'Aktywne'}</span></small>{Boolean(user.must_change_password)&&<small>Wymagana zmiana hasła</small>}{user.modules&&!user.modules.reviewed&&<small className="module-pending">Oczekuje na nadanie dostępu</small>}<small>Utworzono: {time(user.created_at)}</small><small>Ostatnie logowanie: {time(user.last_login)}</small>{user.alias && user.alias!==user.login && <small>{user.alias}</small>}</div></div>
      <span className="unit">{department(user.department_id)}{!user.department_id&&user.declared_department_id&&<small> Deklaracja: {department(user.declared_department_id)}</small>}</span><span className={'role-tag '+user.role}>{roles[user.role]}</span>
      <button className="secondary edit" disabled={busy} aria-expanded={editing===user.id} aria-label={'Edytuj konto '+user.login} onClick={()=>{setEditing(editing===user.id?null:user.id);setMessage('');}}>Edytuj</button>
      {editing===user.id && <div className="account-actions"><button type="button" className="secondary" disabled={busy || user.id===data.id} onClick={()=>setConfirm({id:user.id,action:'status'})}>{user.blocked?'Odblokuj konto':'Zablokuj konto'}</button>
        {data.mailSecurity?.configured&&user.mailVerified&&<button type="button" className="secondary" disabled={busy||user.blocked} onClick={()=>setConfirm({id:user.id,action:"reset-email"})}>Wyślij kod resetowania e-mailem</button>}
        <button type="button" className="secondary" disabled={busy || user.blocked} onClick={()=>setConfirm({id:user.id,action:'reset'})}>Wygeneruj kod resetowania</button>
        {confirm?.id===user.id && <div><p>{confirm.action==='reset-email'?'Wysłać kod na zweryfikowany adres?':confirm.action==='reset'?'Wygenerować awaryjny jednorazowy kod?':user.blocked?'Odblokować konto?':'Zablokować konto i zakończyć jego sesje?'}</p><button disabled={busy} onClick={()=>manage(user,confirm.action)}>Potwierdź</button> <button className="secondary" disabled={busy} onClick={()=>setConfirm(null)}>Anuluj operację</button></div>}</div>}
      {editing===user.id && <form className="user-edit" onSubmit={e=>submit(e,user)}>
        <label>Imię<input name="first_name" maxLength="80" defaultValue={user.first_name || ''}/></label>
        <label>Nazwisko<input name="last_name" maxLength="100" defaultValue={user.last_name || ''}/></label>
        <label>E-mail<input type="email" name="email" maxLength="254" defaultValue={user.email || ''}/></label>
        <label>Funkcja służbowa<input name="job_title" maxLength="120" defaultValue={user.job_title || ''}/></label>
        <label>Dział<select aria-label="Dział" name="departmentId" defaultValue={user.department_id || ''}><option value="">Bez przypisania</option>
          {data.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label>Rola<select aria-label="Rola" name="role" disabled={user.id===data.id} defaultValue={user.role}>
          {Object.entries(roles).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <fieldset className="permissions"><legend>Indywidualne uprawnienia</legend>
          <label className="scope-label">Zakres raportu budżetów<select name="budgetScope" defaultValue={user.view_budgets?'all':user.department_budgets?'department':'none'}>
            <option value="none">Brak dodatkowego raportu</option><option value="department">Tylko własny dział</option><option value="all">Wszystkie działy</option></select></label>
          <label className="scope-label">Zakres historii decyzji<select name="historyScope" defaultValue={user.view_history?'all':user.department_history?'department':'none'}>
            <option value="none">Brak dodatkowego raportu</option><option value="department">Tylko własny dział</option><option value="all">Wszystkie działy</option></select></label>
          <label><input type="checkbox" name="submit_expenses" defaultChecked={user.submit_expenses!==0}/>Zgłaszanie wydatków (pracownik)</label>
          <label><input type="checkbox" name="decide_expenses" defaultChecked={user.decide_expenses!==0}/>Podejmowanie decyzji (skarbnik)</label>
          <small>Uprawnienia do operacji obowiązują tylko dla wskazanej roli. Kierownik działu ma wyłącznie podgląd finansowy swojego działu, niezależnie od ustawień dodatkowych. Skarbnik zawsze widzi oba raporty; można wyłączyć podejmowanie decyzji. Pracownik zachowuje podgląd własnych zgłoszeń i podstawowych danych swojego działu.</small>
        </fieldset>
        <button disabled={busy}>Zapisz zmiany</button><button type="button" className="secondary" disabled={busy} onClick={()=>setEditing(null)}>Anuluj</button>
      </form>}{editing===user.id&&user.modules&&<ModuleAccess key={user.id+'-'+user.role} user={user} save={saveModules}/>}</li>)}</ul>
    {!visible.length && <p>Brak kont pasujących do wyszukiwania.</p>}<p role="status">{message}</p>{resetCode && <div className="reset-code"><p>Kod ważny 15 minut. Przekaż go użytkownikowi bezpiecznym kanałem. Nie zapisuj go w dzienniku.</p><input aria-label="Kod resetowania" readOnly value={resetCode} onFocus={e=>e.target.select()}/><button className="secondary" onClick={()=>setResetCode('')}>Ukryj kod</button></div>}</section>;
}
function Departments({ data, save }) {
  const [editing,setEditing] = useState(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const input = {budgetCents:Math.round(form.elements.budget.valueAsNumber*100),expectedPeriod:data.period.id};
    if (editing === 'new') input.name = values.get('name');
    else input.id = editing;
    setBusy(true);
    try {
      await save(input);
      setMessage(editing === 'new' ? 'Dodano dział.' : 'Zapisano budżet działu.');
      setEditing(null);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  const selected = data.departments.find(d=>d.id===editing);
  function open(id) { setEditing(id); setMessage(''); }
  return <section id="departments" tabIndex={-1} className="directory departments"><div className="directory-head"><h2>Działy <span>{data.departments.length}</span></h2>
    <button disabled={busy} onClick={()=>open('new')}>Dodaj dział</button></div>
    <ul>{data.departments.map(d=><li key={d.id}><div><strong>{d.name}</strong><small>Budżet: {money(d.budget_cents)}</small></div>
      <button className="secondary" disabled={busy} aria-label={'Zmień budżet: '+d.name} onClick={()=>open(d.id)}>Zmień budżet</button></li>)}</ul>
    {editing && <form className="department-edit" key={editing} onSubmit={submit}>
      {editing === 'new' ? <label>Nazwa działu<input name="name" required maxLength="100" autoFocus/></label> : <strong>{selected?.name}</strong>}
      <label>Budżet (zł)<input autoFocus={editing !== 'new'} type="number" step=".01" min="0" max="999999999.99" name="budget" defaultValue={selected ? (selected.budget_cents/100).toFixed(2) : ''} required/></label>
      <button disabled={busy}>{editing === 'new' ? 'Utwórz dział' : 'Zapisz budżet'}</button>
      <button type="button" className="secondary" disabled={busy} onClick={()=>open(null)}>Anuluj</button>
    </form>}<p role="status">{message}</p></section>;
}
const auditLabels = {department_declared:'Deklaracja działu',access_create:'Utworzenie wniosku o dostęp',access_save:'Edycja wniosku o dostęp',access_submit:'Przekazanie wniosku o dostęp',access_approve:'Zatwierdzenie wniosku o dostęp',access_return:'Zwrot wniosku o dostęp',access_reject:'Odrzucenie wniosku o dostęp',modules_changed:'Zmiana dostępu do modułów',mail_verify:'Weryfikacja adresu bezpieczeństwa',mail_enable:'Włączenie kodów logowania',mail_disable:'Wyłączenie kodów logowania',mail_login_verified:'Logowanie z kodem e-mail',mail_recovery_used:'Użycie kodu awaryjnego',mail_owner_recovery:'Odzyskanie przez właściciela instalacji',password_reset_completed:'Zresetowano hasło',supplier_create:'Dodanie kontrahenta',supplier_update:'Edycja kontrahenta',supplier_status:'Zmiana statusu kontrahenta',invoice_create:'Rejestracja faktury',invoice_void:'Anulowanie faktury',payment_add:'Rejestracja płatności',payment_reverse:'Odwrócenie zapisu płatności',profile_updated:'Aktualizacja własnego profilu',calendar_create:'Dodanie wydarzenia',calendar_update:'Edycja wydarzenia',calendar_delete:'Usunięcie wydarzenia',user_created:'Utworzenie konta',password_changed:'Zmiana hasła',document_attached:'Dołączenie dokumentu',expense_settled:'Rozliczenie wydatku',expense_corrected:'Korekta finansowa',category_created:'Utworzenie kategorii',category_limit_changed:'Zmiana limitu kategorii',period_opened:'Otwarcie okresu budżetowego',user_updated:'Edycja konta i uprawnień',account_blocked:'Blokada konta',account_unblocked:'Odblokowanie konta',password_reset_issued:'Wydanie kodu resetowania',department_change:'Zmiana budżetu lub działu'};
function Audit({rows=[],departments=[],categories=[]}) {
  const [query,setQuery]=useState(''),[action,setAction]=useState(''),[limit,setLimit]=useState(15);
  const items=rows.map(row=>({row,facts:auditFacts(row,departments,categories),label:auditLabels[row.action]||'Inna operacja'}));
  const filter=query.trim().toLocaleLowerCase('pl');
  const visible=items.filter(({row,facts,label})=>(!action||row.action===action)&&(!filter||[row.actor,row.target,label,...facts.flat()].join(' ').toLocaleLowerCase('pl').includes(filter)));
  return <section id="audit" tabIndex={-1} className="request-form admin-audit"><div className="audit-heading"><div><h2>Dziennik administracyjny</h2><p>Historia ostatnich 200 operacji. Kody i hasła nie są wyświetlane.</p></div><span className="audit-count">{visible.length} operacji</span></div>
    <div className="history-filters"><label>Szukaj w dzienniku<input type="search" value={query} onChange={e=>{setQuery(e.target.value);setLimit(15);}} placeholder="Użytkownik, dział, operacja…"/></label>
      <label>Rodzaj operacji<select value={action} onChange={e=>{setAction(e.target.value);setLimit(15);}}><option value="">Wszystkie operacje</option>{[...new Set(rows.map(r=>r.action))].map(key=><option key={key} value={key}>{auditLabels[key]||'Inna operacja'}</option>)}</select></label></div>
    {visible.length?<ul className="audit-list">{visible.slice(0,limit).map(({row,facts,label})=><li key={row.id}><div className="audit-icon" aria-hidden="true"><NavigationIcon name={row.action.startsWith('user_')?'users':row.action.includes('password')?'check':row.action.includes('document')?'file':row.action.includes('category')?'chart':'history'}/></div>
      <div className="audit-body"><div className="audit-event"><strong>{label}</strong><time>{decisionDate.format(new Date(row.created_at.replace(' ','T')+'Z'))}</time></div>
      <p className="audit-actor"><b>{row.actor}</b>{row.target&&<> <span>→</span> <b>{row.target}</b></>}</p>
      {facts.length>0&&<dl className="audit-facts">{facts.map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>}</div></li>)}</ul>:<p>Brak operacji pasujących do filtrów.</p>}
    {visible.length>limit&&<button type="button" className="secondary" onClick={()=>setLimit(n=>n+15)}>Pokaż więcej operacji</button>}
  </section>;
}
function Periods({data,save}) {
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function submit(event) {
    event.preventDefault();
    const form=event.currentTarget, values=new FormData(form);
    setBusy(true);setMessage('');
    try {
      await save({year:Number(values.get('year')),month:values.get('month')===''?null:Number(values.get('month')),expectedPeriod:data.period.id});
      form.reset();setMessage('Otwarto nowy okres budżetowy.');
    } catch(error){setMessage(error.message);} finally{setBusy(false);}
  }
  return <section id="periods" tabIndex={-1} className="request-form period-admin"><h2>Okresy budżetowe</h2>
    <p>Aktywny okres: <strong>{data.period.label}</strong>. Zamknięcie zachowuje dotychczasowe budżety i wydatki w archiwum. Nowy okres zaczyna się od zerowych budżetów. Najpierw rozpatrz wszystkie zgłoszenia.</p>
    <form onSubmit={submit}><label>Rok budżetowy<input name="year" type="number" min="2000" max="9998" required defaultValue={new Date().getFullYear()+1}/></label>
      <label>Miesiąc budżetowy<select name="month"><option value="">Cały rok</option>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{new Intl.DateTimeFormat('pl-PL',{month:'long'}).format(new Date(2020,i,1))}</option>)}</select></label>
      <label className="period-confirm"><input type="checkbox" required name="confirm"/> Potwierdzam zamknięcie bieżącego okresu i wyzerowanie nowych budżetów.</label>
      <button disabled={busy}>Otwórz okres</button></form><p role="status">{message}</p></section>;
}
function Archive({rows}) {
  const [selected,setSelected]=useState('');
  if (!rows?.length) return null;
  const periods=Array.from(new Map(rows.map(row=>[row.period_id,row.period_label])).entries());
  const period=periods.some(([id])=>id===selected)?selected:periods[0][0];
  return <section id="archives" tabIndex={-1} className="request-form treasury-budgets" aria-label="Archiwum budżetów"><h2>Archiwum budżetów</h2>
    <label>Okres archiwalny<select value={period} onChange={e=>setSelected(e.target.value)}>{periods.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    <div className="budget-scroll" tabIndex="0" role="region" aria-label="Budżety zamknięte"><table><caption className="sr-only">Archiwalne budżety działów</caption><thead><tr><th scope="col">Dział</th><th scope="col">Budżet</th><th scope="col">Zatwierdzone</th><th scope="col">Niewykorzystane</th></tr></thead>
      <tbody>{rows.filter(row=>row.period_id===period).map(row=><tr key={row.department_id}><th scope="row">{row.department_name}</th><td>{money(row.budget_cents)}</td><td>{money(row.spent)}</td><td>{money(row.budget_cents-row.spent)}</td></tr>)}</tbody></table></div></section>;
}
function Categories({data,create,saveLimit}) {
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  const [department,setDepartment]=useState(data.departments[0]?.id||'');
  const [category,setCategory]=useState('uncategorized');
  const row=data.categoryTotals?.find(r=>r.period_id===data.period.id&&r.department_id===department&&r.category_id===category);
  const [amount,setAmount]=useState(null);
  const currentValue=amount??(row?.limit_cents==null?'':(row.limit_cents/100).toFixed(2));
  async function add(event) {
    event.preventDefault(); const form=event.currentTarget;
    setBusy(true);setMessage('');
    try { await create({name:new FormData(form).get('name')}); form.reset();setMessage('Dodano kategorię.'); }
    catch(error){setMessage(error.message);}finally{setBusy(false);}
  }
  async function update(event,remove=false) {
    event.preventDefault();
    const cents=remove?null:Math.round(event.currentTarget.elements.limit.valueAsNumber*100);
    setBusy(true);setMessage('');
    try { await saveLimit({departmentId:department,categoryId:category,limitCents:cents,expectedPeriod:data.period.id});
      setAmount(null);setMessage(remove?'Usunięto limit kategorii.':'Zapisano limit kategorii.');
    }catch(error){setMessage(error.message);}finally{setBusy(false);}
  }
  return <section id="category-settings" tabIndex={-1} className="request-form category-admin"><h2>Kategorie wydatków i limity</h2>
    <p>Limit dotyczy jednej kategorii, działu i aktywnego okresu. Nie zastępuje budżetu działu. Brak limitu nie oznacza dodatkowych środków.</p>
    <form className="category-create" onSubmit={add}><label>Nazwa kategorii<input name="name" required maxLength="70"/></label><button disabled={busy}>Dodaj kategorię</button></form>
    <form className="category-limit" onSubmit={update}><label>Dział limitu<select value={department} onChange={e=>{setDepartment(e.target.value);setAmount(null);}}>{data.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Kategoria limitu<select value={category} onChange={e=>{setCategory(e.target.value);setAmount(null);}}>{data.categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Limit kategorii (zł)<input name="limit" type="number" step=".01" min="0" max="999999999.99" required value={currentValue} onChange={e=>setAmount(e.target.value)}/></label>
      <button disabled={busy||!department}>Zapisz limit</button>
      <button type="button" className="secondary" disabled={busy||!department||row?.limit_cents==null} onClick={e=>update(e,true)}>Usuń limit</button>
    </form><p>Zatwierdzone wydatki kategorii: <strong>{money(row?.spent??0)}</strong></p><p role="status">{message}</p></section>;
}
function CategoryReport({rows,period}) {
  const [selected,setSelected]=useState('');
  const [department,setDepartment]=useState('');
  const periods=Array.from(new Map([[period.id,period.label],...(rows||[]).map(r=>[r.period_id,r.period_label])]).entries());
  const current=periods.some(([id])=>id===selected)?selected:period.id;
  const scoped=(rows||[]).filter(r=>r.period_id===current);
  const departments=Array.from(new Map(scoped.map(r=>[r.department_id,r.department])).entries());
  const visible=scoped.filter(r=>!department||r.department_id===department);
  return <section id="category-report" tabIndex={-1} className="request-form treasury-budgets" aria-label="Wykorzystanie kategorii"><h2>Wykorzystanie kategorii</h2>
    <div className="history-filters"><label>Okres kategorii<select value={current} onChange={e=>{setSelected(e.target.value);setDepartment('');}}>{periods.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    <label>Dział kategorii<select value={department} onChange={e=>setDepartment(e.target.value)}><option value="">Wszystkie dostępne działy</option>{departments.map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label></div>
    {visible.length?<div className="budget-scroll" tabIndex="0" role="region" aria-label="Limity i wydatki kategorii"><table><caption className="sr-only">Limity i wydatki według kategorii</caption><thead><tr>{['Dział','Kategoria','Limit','Zatwierdzone','Oczekujące','Pozostały limit'].map(s=><th key={s} scope="col">{s}</th>)}</tr></thead><tbody>
      {visible.map(r=><tr key={r.department_id+'|'+r.category_id}><th scope="row">{r.department}</th><td>{r.category}</td><td>{r.limit_cents==null?'Bez limitu':money(r.limit_cents)}</td><td>{money(r.spent)}</td><td>{money(r.pending)}</td><td>{r.limit_cents==null?'—':money(r.limit_cents-r.spent)}</td></tr>)}</tbody></table></div>:<p>Brak limitów i wydatków kategorii dla wybranego okresu.</p>}</section>;
}
function CorrectionForm({row,save}) {
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(event) {
    event.preventDefault();
    const form=event.currentTarget;
    const input={newCents:Math.round(form.elements.newAmount.valueAsNumber*100),reason:form.elements.reason.value,
      expectedRevision:row.correction_revision,expectedPeriod:row.period_id};
    setBusy(true);setError('');
    try { await save(row.id,input);setOpen(false); }
    catch(error){setError(error.message);}finally{setBusy(false);}
  }
  return <div className="correction-action"><button type="button" className="secondary" onClick={()=>{setOpen(!open);setError('');}} disabled={busy}>{open?'Anuluj korektę':'Koryguj wydatek'}</button>
    {open && <form className="correction-form" onSubmit={submit}>
      <p>Aktualna kwota: {money(row.cents)}. Kwota 0 zł oznacza pełne rozliczenie zwrotu.</p>
      <label>Nowa kwota (zł)<input name="newAmount" type="number" min="0" max="999999999.99" step=".01" required defaultValue={(row.cents/100).toFixed(2)}/></label>
      <label>Uzasadnienie korekty<input name="reason" maxLength="255" required/></label>
      <button disabled={busy}>Zapisz korektę</button><p role="alert">{error}</p></form>}
  </div>;
}
function CorrectionHistory({rows}) {
  if(!rows?.length) return null;
  return <section id="corrections" tabIndex={-1} className="request-form" aria-label="Historia korekt finansowych"><h2>Historia korekt finansowych</h2>
    <ul>{rows.map(row=><li key={row.id}><div><strong>{row.purpose} · korekta {row.revision}</strong>
      <small>{row.period_label} · {row.actor} · {decisionDate.format(new Date(row.created_at.replace(' ','T')+'Z'))}</small>
      <small>Uzasadnienie: {row.reason}</small></div><div><small>{money(row.before_cents)} → {money(row.after_cents)}</small><b>{row.after_cents>row.before_cents?'+':''}{money(row.after_cents-row.before_cents)}</b></div></li>)}</ul>
  </section>;
}
const documentKinds={quote:'Oferta / wycena',invoice:'Faktura',receipt:'Paragon',payment:'Potwierdzenie płatności',proof:'Inny dokument zakupu lub zwrotu'};
const settlementLabels={awaiting:'Oczekuje na dokumenty',review:'Oczekuje na weryfikację dokumentów',settled:'Rozliczono wydatek'};
function readFile(file) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(String(reader.result).split(',')[1]);
    reader.onerror=()=>reject(new Error('Nie udało się odczytać pliku.'));
    reader.readAsDataURL(file);
  });
}
function ExpenseDocuments({row,actions}) {
  const state=row.documentState;
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
  if(!state||!actions) return null;
  async function upload(event) {
    event.preventDefault();const form=event.currentTarget;
    const values=new FormData(form),file=values.get('file');
    setBusy(true);setMessage('');
    try {
      if(!file?.size||file.size>maxDocumentBytes) throw new Error('Wybierz plik do 3 MB.');
      await actions.upload(row.id,{name:file.name,mime:file.type,kind:values.get('kind'),content:await readFile(file)});
      form.reset();setMessage('Dołączono dokument.');
    }catch(error){setMessage(error.message);}finally{setBusy(false);}
  }
  async function download(id) {
    setBusy(true);setMessage('');
    try {
      const file=await actions.download(id);
      if(!file) throw new Error('Zaloguj się ponownie.');
      const bytes=Uint8Array.from(atob(file.content),c=>c.charCodeAt(0));
      const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
      const link=document.createElement('a');link.href=url;link.download=file.name;document.body.append(link);link.click();link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(error){setMessage(error.message);}finally{setBusy(false);}
  }
  async function settle(event) {
    event.preventDefault();const form=event.currentTarget;setBusy(true);setMessage('');
    try {
      await actions.settle(row.id,{actualCents:Math.round(form.elements.actual.valueAsNumber*100),expectedRevision:state.revision,expectedProofCount:state.proof_count});
      setMessage('Zapisano rozliczenie.');
    }catch(error){setMessage(error.message);}finally{setBusy(false);}
  }
  return <div className="expense-documents">
    {state.status&&<small className={"settlement-state "+state.status}>{settlementLabels[state.status]}</small>}
    <details><summary>Dokumenty ({state.documents.length})</summary>
      {state.documents.map(doc=><div className="document-row" key={doc.id}><span>{documentKinds[doc.kind]}: {doc.name} · {Math.ceil(doc.size_bytes/1024)} KB</span>
        <button type="button" className="secondary" disabled={busy} onClick={()=>download(doc.id)} aria-label={'Pobierz '+doc.name}>Pobierz</button></div>)}
      {!state.documents.length&&<p>Brak dokumentów.</p>}
      {state.canUpload&&<form className="document-form" onSubmit={upload}>
        <label>Rodzaj dokumentu<select name="kind">{(row.status==='pending'?['quote']:['invoice','receipt','payment','proof']).map(kind=><option key={kind} value={kind}>{documentKinds[kind]}</option>)}</select></label>
        <label>Plik dokumentu<input name="file" type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" required/></label>
        <small>PDF, JPG lub PNG, do 3 MB na plik; maksymalnie 6 dokumentów. {local?'W publicznym demo używaj wyłącznie fikcyjnych danych.':''}</small>
        <button disabled={busy}>Dołącz dokument</button></form>}
      {state.canSettle&&<form className="document-form" onSubmit={settle}>
        <label>Faktyczna kwota (zł)<input name="actual" type="number" step=".01" min="0" max="999999999.99" required/></label>
        <label className="document-check"><input type="checkbox" required/> Potwierdzam sprawdzenie dokumentów i kwoty.</label>
        <button disabled={busy}>Rozlicz wydatek</button></form>}
      {state.reviews.length>0&&<div><strong>Historia rozliczeń</strong>{state.reviews.map(review=><small key={review.id}>{money(review.actual_cents)} · {review.reviewer} · {decisionDate.format(new Date(review.created_at.replace(' ','T')+'Z'))} · wersja {review.revision}</small>)}</div>}
      <p role="status">{message}</p>
    </details></div>;
}
function FacultyDashboard({data}) {
  const [period,setPeriod]=useState(data.period.id),[department,setDepartment]=useState('');
  const rows=data.dashboard||[];
  const periods=Array.from(new Map([[data.period.id,data.period.label],...rows.map(r=>[r.period_id,r.period_label])]).entries());
  const current=periods.some(([id])=>id===period)?period:data.period.id;
  const scoped=rows.filter(r=>r.period_id===current);
  const visible=scoped.filter(r=>!department||r.department_id===department);
  const sum=key=>visible.reduce((n,r)=>n+r[key],0);
  const budget=sum('budget_cents'),approved=sum('approved'),settled=sum('settled_cents'),available=budget-approved;
  const pct=(amount,total)=>total?Math.round(amount/total*1000)/10:0;
  const metrics=[['Budżet',budget],['Dostępne środki',available],['Rozliczone wydatki',settled],['Zatwierdzone, nierozliczone',approved-settled]];
  return <section id="dashboard" tabIndex={-1} className="request-form faculty-dashboard" aria-label="Dashboard finansowy">
    <h2>{data.role==='manager'?'Dashboard działu':'Dashboard finansowy organizacji'}</h2>
    <p>{data.role==='manager'?data.department?.name:'Zestawienie wszystkich działów'} · Zatwierdzone wydatki pomniejszają budżet; oczekujące nie rezerwują środków.</p>
    <div className="history-filters"><label>Okres dashboardu<select value={current} onChange={e=>{setPeriod(e.target.value);setDepartment('');}}>{periods.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
    {data.role!=='manager'&&<label>Dział dashboardu<select value={department} onChange={e=>setDepartment(e.target.value)}><option value="">Wszystkie działy</option>{scoped.map(r=><option key={r.department_id} value={r.department_id}>{r.department}</option>)}</select></label>}</div>
    {visible.length?<><div className="faculty-metrics">{metrics.map(([label,amount])=><div key={label} className="faculty-metric"><small>{label}</small><strong>{money(amount)}</strong></div>)}</div>
    <p>Wykorzystanie budżetu: <strong>{budget?pct(approved,budget)+'%':'Brak przydzielonych środków'}</strong></p>
    <div className="faculty-track" aria-hidden="true"><span className="faculty-settled" style={{width:pct(settled,budget)+'%'}}/><span className="faculty-approved" style={{width:pct(approved-settled,budget)+'%'}}/></div>
    <div className="faculty-legend"><span>Rozliczone</span><span>Zatwierdzone, nierozliczone</span><span>Dostępne środki</span></div>
    <div className="faculty-metrics faculty-counts">{[['Oczekujące zgłoszenia',sum('pending_count')],['Brak dokumentów',sum('missing_count')],['Do weryfikacji',sum('review_count')],['Rozliczone zgłoszenia',sum('settled_count')]].map(([label,count])=><div key={label} className="faculty-metric"><small>{label}</small><strong>{count}</strong></div>)}</div>
    <p>Kwota oczekujących zgłoszeń: <strong>{money(sum('pending_cents'))}</strong></p>
    <h3>Porównanie wykorzystania budżetów</h3><div className="budget-scroll" tabIndex="0" role="region" aria-label="Porównanie budżetów dashboardu"><table><caption className="sr-only">Porównanie wykorzystania budżetów</caption><thead><tr>{['Dział','Budżet','Zatwierdzone','Rozliczone','Dostępne','Wykorzystanie'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead><tbody>
      {visible.map(r=><tr key={r.department_id}><th scope="row">{r.department}</th><td>{money(r.budget_cents)}</td><td>{money(r.approved)}</td><td>{money(r.settled_cents)}</td><td>{money(r.budget_cents-r.approved)}</td><td><div className="usage-cell"><span>{r.budget_cents?pct(r.approved,r.budget_cents)+'%':'—'}</span>{r.budget_cents>0&&<div className="mini-track" aria-hidden="true"><span className={r.approved/r.budget_cents>=.9?'near-limit':''} style={{width:Math.min(100,pct(r.approved,r.budget_cents))+'%'}}/></div>}</div></td></tr>)}</tbody></table></div></>:<p>Brak danych dla tego okresu lub przypisanego działu.</p>}
    <small>Rozliczenie oznacza potwierdzenie dokumentów przez skarbnika, nie automatyczne zaksięgowanie płatności.</small>
  </section>;
}
const navigationIcons={accessibility:'M12 3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3M4 8l8 2 8-2M12 10v5m0 0-5 6m5-6 5 6',
  dashboard:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  wallet:'M3 6h18v14H3z M3 6l14-4v4 M15 12h6v4h-6z',
  users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M17 4a4 4 0 0 1 0 8 M22 21v-2a4 4 0 0 0-3-4',
  plus:'M12 5v14 M5 12h14',
  building:'M3 21h18 M5 21V7l7-4 7 4v14 M9 10h1 M14 10h1 M9 14h1 M14 14h1 M10 21v-3h4v3',
  calendar:'M3 5h18v16H3z M7 2v6 M17 2v6 M3 10h18',
  list:'M8 6h13 M8 12h13 M8 18h13 M3 6h1 M3 12h1 M3 18h1',
  chart:'M3 3v18h18 M7 16v-4 M12 16V6 M17 16v-7',
  history:'M3 12a9 9 0 1 0 3-7 M3 3v5h5 M12 7v5l4 2',
  check:'M4 12l5 5L20 6',
  file:'M5 3h9l5 5v13H5z M14 3v6h5 M8 13h8 M8 17h8',
  archive:'M3 4h18v5H3z M5 9v12h14V9 M10 13h4',
  bell:'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 10h18c0-3-3-3-3-10 M10 21h4',
  person:'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10 M3 22v-2a7 7 0 0 1 7-7h4a7 7 0 0 1 7 7v2'
};
function NavigationIcon({name}) {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={navigationIcons[name]}/></svg>;
}
function workspaceGroups(data) {
  const overview=[['today','Strona główna','dashboard']],management=[],reports=[];
  if(data.role==='member')overview.push(['my-expenses','Moje wydatki','wallet']);
  if(data.role==='treasurer'&&data.permissions?.decide_expenses)overview.push(['decision-queue','Do decyzji','check',(data.queue||[]).length]);
  if(data.role==='admin')management.push(['users','Użytkownicy i konta','users'],['departments','Działy organizacji','building'],['periods','Okresy budżetowe','calendar'],['category-settings','Kategorie i limity','list'],['audit','Dziennik operacji','history']);
  if(data.analytics?.allocations.length)reports.push(['analytics','Analizy finansowe','chart']);
  if(data.budgets)reports.push(['budget-report','Budżety i wykresy','chart']);
  if(data.history)reports.push(['decision-history','Decyzje i dokumenty','file']);
  if(data.categoryTotals)reports.push(['category-report','Raport kategorii','chart']);
  if(data.corrections?.length)reports.push(['corrections','Korekty finansowe','history']);
  if(data.archives?.length)reports.push(['archives','Archiwum','archive']);
  if(data.legacy?.length)reports.push(['legacy','Wcześniejsze zgłoszenia','archive']);
  if(data.accessWorkflow)management.push(['access-workflow',data.accessWorkflow.canPropose?'Wnioski o dostęp':'Mój wniosek o dostęp','file',data.accessWorkflow.canDecide?data.accessWorkflow.requests.filter(r=>r.status==='pending').length:data.accessWorkflow.canPropose?data.accessWorkflow.people.filter(p=>!p.assigned_department&&!data.accessWorkflow.requests.some(r=>r.target_id===p.id)).length+data.accessWorkflow.requests.filter(r=>r.status==='returned').length:undefined]);
  const finance=data.ledger?[['invoices','Faktury i płatności','file',data.ledger.invoices.filter(r=>r.status==='overdue').length],...(data.ledger.suppliers?[['suppliers','Kontrahenci','building']]:[])]:[];
  return [['Pulpit',overview],['Faktury i płatności',finance],['Organizacja',[['calendar','Kalendarz wydarzeń','calendar'],['notifications','Powiadomienia','bell',data.notifications?.filter(n=>!n.read).length],['profile','Mój profil','person'],['accessibility','Dostępność','accessibility']]],['Zarządzanie',management],['Raportowanie',reports]].map(([label,items])=>[label,items.filter(([id])=>id==='access-workflow'?Boolean(data.accessWorkflow):canModule(data,id))]);
}
function WorkspaceNav({data,groups,active,navigate}) {
  return <nav className="workspace-nav" aria-label="Nawigacja panelu">
    <div className="nav-identity"><span className="nav-caption">TWÓJ OBSZAR PRACY</span><div className="nav-role"><span className="nav-avatar" aria-hidden="true"><NavigationIcon name="person"/></span><div><strong>{roles[data.role]}</strong>{data.department&&<small>{data.department.name}</small>}</div></div></div>
    {groups.filter(([,links])=>links.length).map(([label,links])=><div className="nav-group" key={label}><span className="nav-caption">{label}</span>{links.map(([id,text,icon,count])=><a key={id} href={'#'+id} aria-current={active===id?'page':undefined} onClick={e=>{if(e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();navigate(id);}}><NavigationIcon name={icon}/><span>{text}</span>{count>0&&<span className="nav-count">{count}</span>}</a>)}</div>)}
  </nav>;
}
function QuickLinks({data,groups,navigate}){
  const wanted=data.role==='admin'?['access-workflow','users','departments','audit']:data.role==='treasurer'?['decision-queue','invoices','budget-report','decision-history']:data.role==='manager'?['access-workflow','budget-report','decision-history','category-report']:['my-expenses','invoices','calendar','access-workflow'];
  const links=groups.flatMap(([,items])=>items).filter(([id])=>wanted.includes(id));
  return links.length>0&&<section className="quick-section" aria-label="Szybkie działania"><h2>Szybkie działania</h2><div className="quick-links">{links.map(([id,label,icon,count])=><button type="button" className="quick-link" key={id} onClick={()=>navigate(id)}><span className="quick-icon"><NavigationIcon name={icon}/></span><span>{label}{count>0&&<small>{count} oczekujących</small>}</span><span aria-hidden="true">›</span></button>)}</div></section>;
}
function Club() {
  const [route,setRoute]=useState(()=>location.hash.slice(1)||'today');
  useEffect(()=>{const listener=()=>setRoute(location.hash.slice(1)||'today');window.addEventListener('hashchange',listener);window.addEventListener('popstate',listener);return()=>{window.removeEventListener('hashchange',listener);window.removeEventListener('popstate',listener);};},[]);
  function navigate(id,replace=false){const url=new URL(location.href);url.hash=id==='today'?'':id;history[replace?'replaceState':'pushState'](null,'',url);setRoute(id);window.scrollTo(0,0);}
  const [recover,setRecover] = useState(false);
  const [notice,setNotice] = useState('');
  function closeRecovery(message) { setRecover(false); setNotice(message); }
  const [entry,setEntry] = useState(() => local ? new URLSearchParams(location.search).get('zaproszenie') : null);
  async function closeEntry() {
    const current = await localClub();
    const url = new URL(location.href);
    url.searchParams.delete('zaproszenie');
    url.hash='';setRoute('today');
    history.replaceState(null,'',url);
    setData(current);
    setEntry(null);
  }
  const [rawData,setRawData] = useState(undefined);
  const data=React.useMemo(()=>organizationView(rawData),[rawData]);
  const setData=setRawData;
  const [error,setError] = useState('');
  useEffect(()=>{ (local ? localClub() : api()).then(setData).catch(()=>setError('Nie udało się wczytać budżetu. Odśwież stronę.')); },[]);
  async function save(input) { setData(await (local ? localClub(input) : api('/requests',input))); }
  async function decide(id,input) {
    setData(await (local ? localClub({...input,decision:id}) : api('/requests/'+id+'/decision',input)));
  }
  async function correct(id,input) {
    setData(await (local?localClub({correction:{id,...input}}):api('/requests/'+encodeURIComponent(id)+'/corrections',input)));
  }
  const documents={upload:async(id,input)=>setData(await (local?localClub({document:{expenseId:id,...input}}):api('/requests/'+encodeURIComponent(id)+'/documents',input))),
    download:id=>local?localClub({downloadDocument:id}):api('/documents/'+encodeURIComponent(id)),
    settle:async(id,input)=>setData(await (local?localClub({settlement:{expenseId:id,...input}}):api('/requests/'+encodeURIComponent(id)+'/settlement',input)))};
  async function createUser(input){
    if(local){await createDemoAccount(input);setData(await localClub());}else setData(await api('/users',input));
  }
  async function changeFirstPassword(input){
    if(local) await changeDemoPassword(input);else await api('/change-password',input);
    navigate('today',true);setData(null);setNotice('Hasło zmienione. Zaloguj się ponownie.');
  }
  async function saveDepartment(input) {
    const path = input.id ? '/departments/'+encodeURIComponent(input.id) : '/departments';
    setData(await (local ? localClub({department:input}) : api(path,input)));
  }
  async function logout() {
    try {
      if (local) await leaveDemo(); else await api('/logout',{});
      setData(null);
      navigate('today',true);
      setError('');
    } catch { setError('Nie udało się wylogować.'); }
  }
  async function workspaceSave(path,key,input){setData(await(local?localClub({[key]:input}):api(path,input)));}
  async function refreshWorkspace(){setData(await(local?localClub():api()));}
  const workspace=Boolean(!entry&&data&&!data.mustChangePassword);
  useAppearance(workspace?data.appearance:undefined);
  useAccessibility(workspace?data.accessibility:undefined);
  const groups=workspace?workspaceGroups(data):[];
  const links=groups.flatMap(([,items])=>items);
  const aliases={'dashboard':'today','faculty-balance':'today','new-expense':'my-expenses','create-user':'users','budget-chart':'budget-report'};
  const requested=aliases[route]||route;
  const active=links.some(([id])=>id===requested)?requested:'today';
  const roleHeading=data?.role==='admin'?'Administracja':data?.role==='treasurer'?'Decyzje skarbnika':data?.role==='manager'?'Panel kierownika działu':'Panel pracownika';
  const heading=active==='today'?roleHeading:links.find(([id])=>id===active)?.[1]||roleHeading;
  const descriptions={'access-workflow':'Deklaracje działów, wnioski i decyzje dotyczące dostępu do modułów.',accessibility:'Ustaw czytelność i sposób poruszania się po aplikacji.',invoices:'Rejestruj faktury i kontroluj rzeczywiste terminy oraz zapisane płatności.',suppliers:'Zarządzaj bazą dostawców i usługodawców.',analytics:'Porównuj okresy, analizuj wydatki i pobieraj raporty finansowe.',calendar:'Planuj spotkania, terminy i przypomnienia.',notifications:'Sprawdzaj informacje o decyzjach, dokumentach i terminach.',profile:'Zarządzaj danymi kontaktowymi, hasłem i wyglądem aplikacji.',today:'Twój dzień i najważniejsze informacje finansowe w jednym miejscu.',users:'Twórz konta, przypisuj role i zarządzaj dostępem.',departments:'Zarządzaj strukturą i budżetami działów.',periods:'Zaplanuj nowy okres i zachowaj historię rozliczeń.', 'category-settings':'Ustal zasady wydatków dla poszczególnych kategorii.',audit:'Sprawdź, kto i kiedy wykonał operację.','my-expenses':'Zgłaszaj zakupy, sprawdzaj decyzje i dodawaj dokumenty.','decision-queue':'Rozpatrz oczekujące wnioski o wydatki.','budget-report':'Porównaj dostępne środki i wykorzystanie budżetów.','decision-history':'Znajdź decyzje, dokumenty i rozliczenia.','category-report':'Porównaj wykorzystanie limitów kategorii.',corrections:'Sprawdź historię zmian zatwierdzonych kwot.',archives:'Przeglądaj zamknięte okresy finansowe.',legacy:'Wcześniejsze zgłoszenia organizacji.'};
  const previousView=React.useRef(null);
  useEffect(()=>{
    const view=workspace?data.id+':'+active:'guest';
    if(previousView.current!==null&&previousView.current!==view)document.getElementById('main-content-heading')?.focus();
    previousView.current=view;
  },[workspace,data?.id,active]);
  const usersProps=workspace&&data.role==='admin'?{
    data,saveModules:async(id,input)=>setData(await(local?localClub({moduleAccess:{id,...input}}):api('/users/'+id+'/modules',input))),update:async(id,input)=>setData(await(local?localClub({assignment:{id,...input}}):api('/users/'+id,input))),
    changeStatus:async(id,blocked)=>setData(await(local?localClub({accountStatus:{id,blocked}}):api('/users/'+id+'/status',{blocked}))),
    reset:async(id,sendEmail=false)=>{if(local){const token=await issueDemoReset(id);setData(await localClub());return {token};}const result=await api('/users/'+id+'/reset',{sendEmail});setData(result.data);return result;}
  }:null;
  return <><a className="skip-link" href="#main-content-heading" onClick={e=>{e.preventDefault();document.getElementById("main-content-heading")?.focus();}}>Przejdź do treści głównej</a><header className={'app-header'+(workspace?'':' guest-header')}><strong><i className="brand-mark" aria-hidden="true"/><span className="brand-title">{brandName}</span></strong><span className="header-account">{entry?'Zaproszenie':[data?.own?.first_name,data?.own?.last_name].filter(Boolean).join(' ')||data?.login||(local?'Demo · zapis na urządzeniu':'Panel organizacji')}{workspace&&<small>{roles[data.role]}</small>}</span>
    {workspace&&<div className="header-tools"><button type="button" className="secondary icon-action" aria-label="Otwórz ustawienia dostępności" title="Dostępność" onClick={()=>navigate("accessibility")}><NavigationIcon name="accessibility"/></button>{canModule(data,'notifications')&&<button type="button" className="secondary icon-action" aria-label={'Powiadomienia: '+(data.notifications||[]).filter(n=>!n.read).length+' nowych'} title="Powiadomienia" onClick={()=>navigate('notifications')}><NavigationIcon name="bell"/>{(data.notifications||[]).some(n=>!n.read)&&<span className="notification-badge">{Math.min(99,data.notifications.filter(n=>!n.read).length)}{data.notifications.filter(n=>!n.read).length>99?'+':''}</span>}</button>}<button type="button" className="secondary icon-action" aria-label="Otwórz mój profil" title="Mój profil" onClick={()=>navigate('profile')}><NavigationIcon name="person"/></button></div>}
    {data&&!entry&&<button className="secondary" onClick={logout}>Wyloguj</button>}</header>
    <main className={workspace?'workspace':'access-page'}>{workspace&&<WorkspaceNav key={data.id} data={data} groups={groups} active={active} navigate={navigate}/>}<div className={workspace?'workspace-content':'access-content'} data-view={workspace?active:undefined}>
    <div className={'page-title'+(!workspace?' auth-brand':'')}>{!workspace&&<div className="auth-brand-label"><i className="brand-mark" aria-hidden="true"/> <span>Panel organizacji</span></div>}{workspace&&<small className="page-eyebrow">{active==='today'?'Pulpit':groups.find(([,items])=>items.some(([id])=>id===active))?.[0]} / {roles[data.role]}</small>}<h1 id="main-content-heading" tabIndex={-1}>{entry?'Konto pracownika':!data?brandName:data.mustChangePassword?'Pierwsze logowanie':heading}</h1>{!workspace&&<><p className="auth-tagline">Wszystko, czego potrzebujesz do zarządzania budżetem i pracą organizacji.</p><div className="auth-features">{[['wallet','Finanse','Budżety, wydatki i faktury'],['file','Dokumenty','Wnioski, decyzje i rozliczenia'],['calendar','Organizacja','Terminy i współpraca']].map(([icon,label,detail])=><div key={label} className="auth-feature"><span className="auth-feature-icon"><NavigationIcon name={icon}/></span><div><strong>{label}</strong><small>{detail}</small></div></div>)}</div><div className="auth-brand-foot"><NavigationIcon name="check"/><span>Dostęp zgodny z rolą i uprawnieniami</span></div></>}{workspace&&<p className="page-description">{descriptions[active]}</p>}</div>
    {error&&<p role="alert">{error}</p>}
    {workspace&&data.period&&<p className="active-period">Aktywny okres budżetowy: <strong>{data.period.label}</strong></p>}
    {workspace?<div className="view-body" key={data.id+'-'+active}>
      {active==='today'&&<><Today name={data.own?.first_name||data.login}/>{!data.modules?.reviewed&&<p className="role-notice" role="status">Twoje konto oczekuje na nadanie dostępu przez administratora.</p>}{data.accessWorkflow?.declaration&&<p className="role-notice">Deklarowany dział: {data.accessWorkflow.declaration.name.replace(/^Wydział /,'Dział ')} · <button type="button" className="secondary" onClick={()=>navigate('access-workflow')}>Sprawdź swój wniosek</button></p>}{canModule(data,'calendar')&&<UpcomingEvents events={data.events} today={data.calendarToday} navigate={navigate}/>}<QuickLinks data={data} groups={groups} navigate={navigate}/>{data.dashboard&&<FacultyDashboard key={data.period.id} data={data}/>}
        {data.role==='member'&&canModule(data,'dashboard')&&<Budget data={data} save={save} documents={documents} summaryOnly/>}
        {data.role==='manager'&&canModule(data,'dashboard')&&<p className="role-notice">Tryb kierownika: podgląd finansów własnego działu, bez operacji finansowych.</p>}
        {data.role==='treasurer'&&canModule(data,'decision-queue')&&!data.permissions?.decide_expenses&&<p className="role-notice">Tryb tylko do odczytu. Nie masz uprawnienia do podejmowania decyzji.</p>}</>}
      {active==='access-workflow'&&data.accessWorkflow&&<AccessWorkflow data={data} local={local} save={input=>workspaceSave('/access-workflow','accessWorkflow',input)} refresh={refreshWorkspace}/>}
      {active==='calendar'&&<EventCalendar data={data} save={input=>workspaceSave('/calendar','calendar',input)}/>}
      {active==='notifications'&&<Notifications items={data.notifications} mark={input=>workspaceSave('/notifications/read','notificationRead',input)} refresh={refreshWorkspace} navigate={navigate}/>}
      {active==='accessibility'&&<AccessibilitySettings preferences={data.accessibility} save={input=>workspaceSave('/accessibility','accessibility',input)}/>}
      {active==='profile'&&<><AppearanceSettings appearance={data.appearance} save={input=>workspaceSave('/appearance','appearance',input)}/><Profile data={data} roleLabel={roles[data.role]} save={input=>workspaceSave('/profile','profile',input)} changePassword={changeFirstPassword}/><MailSecurity status={data.mailSecurity} contact={data.own?.email} start={input=>api('/mail/start',input)} finish={async input=>{const result=await api('/mail/finish',input);setData(result.data);return result;}}/></>}
      {active==='my-expenses'&&data.role==='member'&&<Budget data={data} save={save} documents={documents}/>}
      {active==='decision-queue'&&data.role==='treasurer'&&<Treasury data={data} decide={decide} correct={correct} documents={documents}/>}
      {active==='users'&&usersProps&&<div className="admin-layout"><CreateUser departments={data.departments} create={createUser}/><Users {...usersProps}/>{local&&<Invitations departments={data.departments}/>}</div>}
      {active==='departments'&&data.role==='admin'&&<Departments key={data.period.id} data={data} save={saveDepartment}/>}
      {active==='periods'&&data.role==='admin'&&<Periods data={data} save={async input=>setData(await(local?localClub({period:input}):api('/periods',input)))}/>}
      {active==='category-settings'&&data.role==='admin'&&<Categories key={data.period.id} data={data} create={async input=>setData(await(local?localClub({category:input}):api('/categories',input)))} saveLimit={async input=>setData(await(local?localClub({categoryLimit:input}):api('/category-limits',input)))}/>}
      {active==='audit'&&data.role==='admin'&&<Audit rows={data.audit} departments={data.departments} categories={data.categories}/>}
      {active==='invoices'&&data.ledger&&<Invoices data={data} save={input=>workspaceSave('/invoices','invoice',input)} navigate={navigate} openDocument={async id=>{const doc=await documents.download(id);const bytes=Uint8Array.from(atob(doc.content),c=>c.charCodeAt(0));const url=URL.createObjectURL(new Blob([bytes],{type:doc.mime}));const a=document.createElement('a');a.href=url;a.download=doc.name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}}/>}
      {active==='suppliers'&&data.ledger?.suppliers&&<Suppliers ledger={data.ledger} save={input=>workspaceSave('/invoices','invoice',input)}/>}
      {active==='analytics'&&data.analytics&&<Analytics data={data}/>}
      {active==='budget-report'&&data.budgets&&<><TreasuryReport budgets={data.budgets} view="budgets"/><BudgetChart budgets={data.budgets}/></>}
      {active==='decision-history'&&data.history&&<TreasuryReport budgets={data.budgets} history={data.history} view="history" correctionData={data} correct={data.role==='treasurer'&&canModule(data,'corrections')?correct:undefined} documents={documents}/>}
      {active==='category-report'&&data.categoryTotals&&<CategoryReport key={data.period.id} rows={data.categoryTotals} period={data.period}/>}
      {active==='corrections'&&<CorrectionHistory rows={data.corrections}/>}
      {active==='archives'&&<Archive rows={data.archives}/>}
      {active==='legacy'&&<section className="request-form"><h2>Wcześniejsze zgłoszenia</h2><ul>{data.legacy.map((row,i)=><li key={i}>{row.purpose} · {statuses[row.status]} · {money(row.cents)}</li>)}</ul></section>}
    </div>:entry?<DemoEntry token={entry} signedIn={closeEntry} cancel={closeEntry}/>:data?.mustChangePassword?<FirstPassword change={changeFirstPassword}/>:data===null?(recover?<ResetForm sendReset={local?undefined:input=>api('/email-reset',input)} reset={(token,password)=>local?resetDemoPassword(token,password):api('/reset-password',{token,password})} close={closeRecovery}/>:local?<DemoEntry signedIn={closeEntry} recover={()=>setRecover(true)} notice={notice}/>:<Account signIn={value=>{navigate('today',true);setData(value);}} recover={()=>setRecover(true)} notice={notice}/>):!error&&<p role="status">Wczytywanie budżetu…</p>}
    {workspace&&!installed&&<footer><a href="./osobisty.html">Poprzednia wersja · budżet osobisty</a></footer>}</div></main></>;
}

createRoot(document.getElementById('root')).render(<Club/>);
