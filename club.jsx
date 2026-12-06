import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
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
  return <section className="account"><h2>{register ? 'Nowe konto członka' : 'Logowanie członka'}</h2>
    <form onSubmit={submit}><label>Login<input autoComplete="username" required minLength="3" maxLength="48" name="login"/></label>
    <label>Hasło<input autoComplete={register ? 'new-password' : 'current-password'} type="password" required minLength="8" maxLength="128" name="password"/></label>
    <button disabled={busy}>{register ? 'Utwórz konto' : 'Zaloguj się'}</button></form>
    <button className="secondary" onClick={()=>{setRegister(!register);setMessage('');}}>{register ? 'Mam już konto' : 'Załóż konto'}</button>
    <p role="status">{message}</p></section>;
}

function Budget({ data, save }) {
  const [eventId,setEventId] = useState(data.events[0].id);
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  const selected = data.events.find(event => event.id === eventId);
  const requests = data.requests.filter(row => row.event_id === eventId);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const purpose = form.elements.purpose.value.trim();
    if (!purpose) { setMessage('Wpisz cel zakupu.'); return; }
    setBusy(true);
    try {
      await save({ eventId, purpose, cents:Math.round(form.elements.amount.valueAsNumber * 100) });
      form.reset();
      setMessage('Zgłoszenie zapisane. Oczekuje na decyzję skarbnika.');
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <><label className="picker">Wydarzenie<select value={eventId} disabled={busy} onChange={event=>{setEventId(event.target.value);setMessage('');}}>
    {data.events.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <section className="metrics club-metrics" aria-label="Budżet wydarzenia">
      {[['Dostępne środki',selected.budget_cents-selected.spent],['Budżet wydarzenia',selected.budget_cents],
        ['Zatwierdzone wydatki',selected.spent],['Oczekuje na decyzję',selected.pending]].map(([label,amount])=>
        <article key={label}><h2>{label}</h2><b>{money(amount)}</b></article>)}</section>
    <section className="request-form"><h2>Zgłoś wydatek</h2><form onSubmit={submit}>
      <label>Cel zakupu<input name="purpose" placeholder="np. materiały na warsztaty" required maxLength="255"/></label>
      <label>Kwota (zł)<input name="amount" type="number" step=".01" min=".01" max="999999999.99" required/></label>
      <button disabled={busy}>Wyślij zgłoszenie</button></form><p role="status">{message}</p></section>
    <section><h2>Moje zgłoszenia</h2>{requests.length ? <ul>{requests.map(row=>
      <li key={row.id}><div><strong>{row.purpose}</strong><small>{statuses[row.status]}</small></div><b>{money(row.cents)}</b></li>)}</ul> :
      <p>Nie masz jeszcze zgłoszeń dla tego wydarzenia.</p>}</section></>;
}

function Club() {
  const [data,setData] = useState(undefined);
  const [error,setError] = useState('');
  useEffect(()=>{ (local ? localClub() : api()).then(setData).catch(()=>setError('Nie udało się wczytać budżetu. Odśwież stronę.')); },[]);
  async function save(input) { setData(await (local ? localClub(input) : api('/requests',input))); }
  return <><header><strong>Budżet koła</strong><span>{local ? 'Demo · zapis na urządzeniu' : data?.login || 'Panel członka'}</span>
    {!local && data && <button className="secondary" onClick={async()=>{try {await api('/logout',{});setData(null);} catch {setError('Nie udało się wylogować.');}}}>Wyloguj</button>}</header>
    <main><p className="period">KOŁO NAUKOWE</p><h1>Budżety wydarzeń</h1>
    {error && <p role="alert">{error}</p>}
    {data ? <Budget data={data} save={save}/> : data === null ? <Account signIn={setData}/> : !error && <p role="status">Wczytywanie budżetu…</p>}
    <footer><a href="./osobisty.html">Poprzednia wersja · budżet osobisty</a></footer></main></>;
}
createRoot(document.getElementById('root')).render(<Club/>);
