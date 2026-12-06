import React, { useEffect, useState } from 'react';
import { Pavilion } from './pavilion.jsx';
import { createRoot } from 'react-dom/client';
import { Invitations, DemoEntry } from './demo-entry.jsx';
import { leaveDemo } from './database/demo-accounts.js';
import { localClub } from './database/local-club.js';

const local = typeof DEVICE_BUDGET !== 'undefined' && DEVICE_BUDGET;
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

function Account({ signIn }) {
  const [register,setRegister] = useState(false);
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try { signIn(await api(register ? '/register' : '/login', values)); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <section className="account"><h2>{register ? 'Nowe konto pracownika' : 'Logowanie pracownika'}</h2>
    <form onSubmit={submit}><label>Login<input autoComplete="username" required minLength="3" maxLength="48" name="login"/></label>
    <label>Hasło<input autoComplete={register ? 'new-password' : 'current-password'} type="password" required minLength="8" maxLength="128" name="password"/></label>
    <button disabled={busy}>{register ? 'Utwórz konto' : 'Zaloguj się'}</button></form>
    <button className="secondary" onClick={()=>{setRegister(!register);setMessage('');}}>{register ? 'Mam już konto' : 'Załóż konto'}</button>
    <p role="status">{message}</p></section>;
}

function Budget({ data, save }) {
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const dept = data.department;
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const purpose = form.elements.purpose.value.trim();
    if (!purpose) { setMessage('Wpisz cel zakupu.'); return; }
    setBusy(true);
    try {
      await save({ purpose,cents:Math.round(form.elements.amount.valueAsNumber * 100) });
      form.reset();
      setMessage('Zgłoszenie zapisane. Oczekuje na decyzję skarbnika.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <>{dept ? <><h2>{dept.name}</h2><section className="metrics club-metrics" aria-label="Budżet wydziału">
    {[['Dostępne środki',dept.budget_cents-dept.spent],['Budżet wydziału',dept.budget_cents],
      ['Zatwierdzone wydatki',dept.spent],['Oczekuje na decyzję',dept.pending]].map(([label,amount])=>
      <article key={label}><h2>{label}</h2><b>{money(amount)}</b></article>)}</section>
    <section className="request-form"><h2>Zgłoś wydatek</h2><form onSubmit={submit}>
      <label>Cel zakupu<input name="purpose" placeholder="np. materiały do pracowni" required maxLength="255"/></label>
      <label>Kwota (zł)<input name="amount" type="number" step=".01" min=".01" max="999999999.99" required/></label>
      <button disabled={busy}>Wyślij zgłoszenie</button></form><p role="status">{message}</p></section></> :
    <p>Administrator musi przypisać Twoje konto do wydziału. Po przypisaniu odśwież stronę.</p>}
    <section><h2>Moje zgłoszenia</h2>{data.requests.length ? <ul>{data.requests.map(row=>
      <li key={row.id}><div><strong>{row.purpose}</strong><small>{row.department} · {statuses[row.status]}</small>
      {row.reason && <small>Powód odrzucenia: {row.reason}</small>}</div><b>{money(row.cents)}</b></li>)}</ul> :
      <p>Nie masz jeszcze zgłoszeń.</p>}</section></>;
}

const decisionDate = new Intl.DateTimeFormat('pl-PL',{dateStyle:'medium',timeStyle:'short'});

function BudgetChart({ budgets }) {
  const maximum = budgets.reduce((max, row) => Math.max(max, row.budget_cents), 0);
  return <section className="request-form budget-chart" aria-labelledby="budget-chart-title">
    <h2 id="budget-chart-title">Wykorzystanie budżetów</h2>
    <p>Kwota wydana obejmuje zatwierdzone wydatki. Długość całego paska odpowiada budżetowi wydziału.</p>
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
function TreasuryReport({ budgets, history }) {
  const [department,setDepartment] = useState('');
  const [status,setStatus] = useState('');
  const departments = budgets ?? Array.from(new Map((history || []).map(row=>[row.department_id,{id:row.department_id,name:row.department}])).values());
  const visible = (history || []).filter(row => (!department || row.department_id===department) && (!status || row.status===status));
  return <>{budgets && <section className="request-form treasury-budgets"><h2>Budżety wydziałów</h2>
    <div className="budget-scroll" tabIndex="0" role="region" aria-label="Zestawienie budżetów wydziałów">
      <table><thead><tr>{['Wydział','Budżet','Zatwierdzone','Oczekujące','Dostępne środki'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
      <tbody>{budgets.map(d=><tr key={d.id}><th scope="row">{d.name}</th><td>{money(d.budget_cents)}</td><td>{money(d.spent)}</td>
        <td>{money(d.pending)}</td><td><strong>{money(d.budget_cents-d.spent)}</strong></td></tr>)}</tbody></table>
    </div></section>}
    {history && <section className="request-form" aria-label="Historia decyzji"><h2>Historia decyzji</h2>
      <div className="history-filters"><label>Wydział w historii<select aria-label="Wydział w historii" value={department} onChange={e=>setDepartment(e.target.value)}>
        <option value="">Wszystkie wydziały</option>{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Status decyzji<select aria-label="Status decyzji" value={status} onChange={e=>setStatus(e.target.value)}>
        <option value="">Wszystkie decyzje</option><option value="approved">Zatwierdzone</option><option value="rejected">Odrzucone</option></select></label></div>
      {visible.length ? <ul>{visible.map(row=><li key={row.id}><div><strong>{row.purpose}</strong>
        <small>{row.department} · {row.employee}</small><small>{statuses[row.status]} · {decisionDate.format(new Date(row.decided_at.replace(' ','T')+'Z'))} · {row.reviewer}</small>
        {row.reason && <small>Powód odrzucenia: {row.reason}</small>}</div><b>{money(row.cents)}</b></li>)}</ul> :
        <p>Brak decyzji dla wybranych filtrów.</p>}
    </section>}</>;
}
function Treasury({ data, decide }) {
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
  return <><BudgetChart budgets={data.budgets}/><section><h2>Zgłoszenia do decyzji</h2>
    {!data.queue.length && <p>Brak oczekujących zgłoszeń.</p>}
    {data.queue.map(row=><section className="request-form" key={row.id}><h3>{row.purpose}</h3>
      <p>{row.employee} · {row.department}</p><p>Kwota <b>{money(row.cents)}</b> · Dostępne {money(row.available)} · Po zatwierdzeniu {money(row.available-row.cents)}</p>
      <form onSubmit={e=>submit(e,row)}><label>Powód odrzucenia<input name="reason" maxLength="255"/></label>
      <button value="approved" disabled={busy || row.cents > row.available}>Zatwierdź</button>
      <button className="secondary" value="rejected" disabled={busy}>Odrzuć</button></form></section>)}
    <p role="status">{message}</p></section><TreasuryReport budgets={data.budgets} history={data.history}/></>;
}

const roles = {member:'Pracownik',treasurer:'Skarbnik',admin:'Administrator'};

function Users({ data, update }) {
  const [query,setQuery] = useState('');
  const [editing,setEditing] = useState(null);
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const department = id => data.departments.find(d=>d.id === id)?.name || 'Bez przypisania';
  const visible = data.users.filter(user=>
    [user.login,user.alias,user.first_name,user.last_name,user.job_title,user.email,department(user.department_id),roles[user.role]].join(' ').toLocaleLowerCase('pl').includes(query.trim().toLocaleLowerCase('pl')));
  async function submit(event,user) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    try { await update(user.id,{departmentId:values.departmentId || null,role:values.role || user.role,profile:{first_name:values.first_name,last_name:values.last_name,email:values.email,job_title:values.job_title,view_budgets:values.view_budgets === 'on',view_history:values.view_history === 'on'}}); setEditing(null); setMessage('Zapisano zmiany dla konta '+user.login+'.'); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <section className="directory"><div className="directory-head"><h2>Użytkownicy <span>{data.users.length}</span></h2>
    <label className="search"><span className="sr-only">Szukaj użytkownika</span><input type="search" placeholder="Szukaj użytkownika…" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
    <ul className="people">{visible.map(user=><li key={user.id}>
      <div className="person"><span className={'avatar '+user.role} aria-hidden="true">{user.login.slice(0,2).toLocaleUpperCase('pl')}</span>
      <div><strong>{[user.first_name,user.last_name].filter(Boolean).join(' ') || user.login}</strong>{(user.first_name || user.last_name) && <small>{user.login}</small>}{user.job_title && <small>{user.job_title}</small>}{user.alias && user.alias!==user.login && <small>{user.alias}</small>}</div></div>
      <span className="unit">{department(user.department_id)}</span><span className={'role-tag '+user.role}>{roles[user.role]}</span>
      <button className="secondary edit" disabled={busy} aria-expanded={editing===user.id} aria-label={'Edytuj konto '+user.login} onClick={()=>{setEditing(editing===user.id?null:user.id);setMessage('');}}>Edytuj</button>
      {editing===user.id && <form className="user-edit" onSubmit={e=>submit(e,user)}>
        <label>Imię<input name="first_name" maxLength="80" defaultValue={user.first_name || ''}/></label>
        <label>Nazwisko<input name="last_name" maxLength="100" defaultValue={user.last_name || ''}/></label>
        <label>E-mail<input type="email" name="email" maxLength="254" defaultValue={user.email || ''}/></label>
        <label>Funkcja służbowa<input name="job_title" maxLength="120" defaultValue={user.job_title || ''}/></label>
        <label>Wydział<select aria-label="Wydział" name="departmentId" defaultValue={user.department_id || ''}><option value="">Bez przypisania</option>
          {data.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label>Rola<select aria-label="Rola" name="role" disabled={user.id===data.id} defaultValue={user.role}>
          {Object.entries(roles).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <fieldset className="permissions"><legend>Dodatkowe uprawnienia do podglądu</legend>
          <label><input type="checkbox" name="view_budgets" defaultChecked={Boolean(user.view_budgets)}/>Budżety wszystkich wydziałów</label>
          <label><input type="checkbox" name="view_history" defaultChecked={Boolean(user.view_history)}/>Historia decyzji wszystkich wydziałów</label>
          <small>Skarbnik ma dostęp do obu raportów z racji pełnionej roli.</small>
        </fieldset>
        <button disabled={busy}>Zapisz zmiany</button><button type="button" className="secondary" disabled={busy} onClick={()=>setEditing(null)}>Anuluj</button>
      </form>}</li>)}</ul>
    {!visible.length && <p>Brak kont pasujących do wyszukiwania.</p>}<p role="status">{message}</p></section>;
}
function Departments({ data, save }) {
  const [editing,setEditing] = useState(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const input = {budgetCents:Math.round(form.elements.budget.valueAsNumber*100)};
    if (editing === 'new') input.name = values.get('name');
    else input.id = editing;
    setBusy(true);
    try {
      await save(input);
      setMessage(editing === 'new' ? 'Dodano wydział.' : 'Zapisano budżet wydziału.');
      setEditing(null);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  const selected = data.departments.find(d=>d.id===editing);
  function open(id) { setEditing(id); setMessage(''); }
  return <section className="directory departments"><div className="directory-head"><h2>Wydziały <span>{data.departments.length}</span></h2>
    <button disabled={busy} onClick={()=>open('new')}>Dodaj wydział</button></div>
    <ul>{data.departments.map(d=><li key={d.id}><div><strong>{d.name}</strong><small>Budżet: {money(d.budget_cents)}</small></div>
      <button className="secondary" disabled={busy} aria-label={'Zmień budżet: '+d.name} onClick={()=>open(d.id)}>Zmień budżet</button></li>)}</ul>
    {editing && <form className="department-edit" key={editing} onSubmit={submit}>
      {editing === 'new' ? <label>Nazwa wydziału<input name="name" required maxLength="100" autoFocus/></label> : <strong>{selected?.name}</strong>}
      <label>Budżet (zł)<input autoFocus={editing !== 'new'} type="number" step=".01" min="0" max="999999999.99" name="budget" defaultValue={selected ? (selected.budget_cents/100).toFixed(2) : ''} required/></label>
      <button disabled={busy}>{editing === 'new' ? 'Utwórz wydział' : 'Zapisz budżet'}</button>
      <button type="button" className="secondary" disabled={busy} onClick={()=>open(null)}>Anuluj</button>
    </form>}<p role="status">{message}</p></section>;
}
function Club() {
  const [entry,setEntry] = useState(() => local ? new URLSearchParams(location.search).get('zaproszenie') : null);
  async function closeEntry() {
    const current = await localClub();
    const url = new URL(location.href);
    url.searchParams.delete('zaproszenie');
    history.replaceState(null,'',url);
    setData(current);
    setEntry(null);
  }
  const [data,setData] = useState(undefined);
  const [error,setError] = useState('');
  useEffect(()=>{ (local ? localClub() : api()).then(setData).catch(()=>setError('Nie udało się wczytać budżetu. Odśwież stronę.')); },[]);
  async function save(input) { setData(await (local ? localClub(input) : api('/requests',input))); }
  async function decide(id,input) {
    setData(await (local ? localClub({...input,decision:id}) : api('/requests/'+id+'/decision',input)));
  }
  async function saveDepartment(input) {
    const path = input.id ? '/departments/'+encodeURIComponent(input.id) : '/departments';
    setData(await (local ? localClub({department:input}) : api(path,input)));
  }
  async function logout() {
    try {
      if (local) await leaveDemo(); else await api('/logout',{});
      setData(null);
      setError('');
    } catch { setError('Nie udało się wylogować.'); }
  }
  return <><header><strong><i className="brand-mark" aria-hidden="true"/>Budżet wydziałów</strong><span>{entry ? 'Zaproszenie' : [data?.own?.first_name,data?.own?.last_name].filter(Boolean).join(' ') || data?.login || (local ? 'Demo · zapis na urządzeniu' : 'Panel instytucji')}</span>
    {data && !entry && <button className="secondary" onClick={logout}>Wyloguj</button>}</header>
    <main className={entry || !data ? 'access-page' : 'workspace'}><div className="page-title"><h1>{entry ? 'Konto pracownika' : !data ? 'Budżet instytucji' : data.role === 'admin' ? 'Administracja' : data.role === 'treasurer' ? 'Decyzje skarbnika' : 'Panel pracownika'}</h1>{(entry || !data) && <Pavilion/>}</div>
    {error && <p role="alert">{error}</p>}
    {entry ? <DemoEntry token={entry} signedIn={closeEntry} cancel={closeEntry}/> : data ? data.role === 'admin' ? <div className="admin-layout"><Users data={data} update={async(id,input)=>setData(await (local ? localClub({assignment:{id,...input}}) : api('/users/'+id,input)))}/>{local && <Invitations departments={data.departments}/>}<Departments data={data} save={saveDepartment}/></div> :
      data.role === 'treasurer' ? <Treasury data={data} decide={decide}/> : <Budget data={data} save={save}/> :
      data === null ? (local ? <DemoEntry signedIn={closeEntry}/> : <Account signIn={setData}/>) : !error && <p role="status">Wczytywanie budżetu…</p>}
    {!entry && data && data.role !== 'treasurer' && (data.budgets || data.history) && <>
      {data.budgets && <BudgetChart budgets={data.budgets}/>}
      <TreasuryReport budgets={data.budgets} history={data.history}/>
    </>}
    {!entry && data?.legacy?.length > 0 && <details><summary>Wcześniejsze zgłoszenia koła</summary><ul>{data.legacy.map((row,i)=><li key={i}>{row.purpose} · {statuses[row.status]} · {money(row.cents)}</li>)}</ul></details>}
    {data && !entry && <footer><a href="./osobisty.html">Poprzednia wersja · budżet osobisty</a></footer>}</main></>;
}
createRoot(document.getElementById('root')).render(<Club/>);
