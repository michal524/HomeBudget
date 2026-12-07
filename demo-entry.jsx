import React, { useEffect, useState } from 'react';
import {RegistrationFields} from './ui/AccessWorkflow.jsx';
import { demoAccounts, enterDemo, inviteDepartment, issueInvite, demoRegistrationDepartments } from './database/demo-accounts.js';

export function Invitations({ departments }) {
  const [link,setLink] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  async function create(event) {
    event.preventDefault();
    const id = event.currentTarget.elements.department.value;
    setBusy(true);
    try { setLink(await issueInvite(id)); setMessage(''); }
    catch { setMessage('Nie udało się utworzyć zaproszenia. Spróbuj ponownie.'); }
    finally { setBusy(false); }
  }
  return <section className="request-form"><h2>Zaproś pracownika</h2>
    <p>Wybierz dział i otwórz jednorazowe zaproszenie w tej samej przeglądarce.</p>
    <form onSubmit={create}><label>Dział pracownika<select name="department">{departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    <button disabled={busy}>Utwórz zaproszenie</button></form>
    {link && <p><a href={link}>Otwórz zaproszenie</a></p>}
    <p role="status">{message}</p></section>;
}

export function DemoEntry({ token, signedIn, cancel, recover, notice }) {
  const [register,setRegister]=useState(false);
  const [department,setDepartment] = useState('');
  const [message,setMessage] = useState('');
  const [busy,setBusy] = useState(false);
  useEffect(()=>{
    if (token) inviteDepartment(token).then(setDepartment).catch(error=>setMessage(error.message));
  },[token]);
  async function submit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await enterDemo(values.get('login'),values.get('password'),token,register&&!token?Object.fromEntries(values):undefined);
      await signedIn();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <section className="account"><h2>{token ? 'Rejestracja z zaproszenia' : register?'Nowe konto pracownika':'Zaloguj się'}</h2>
    {department && <p>Twój dział: <strong>{department}</strong></p>}
    {(!token || department) && <form onSubmit={submit}>
      <label>Login<input name="login" autoComplete="username" required minLength="3" maxLength="48"/></label>
      <label>Hasło<input name="password" type="password" autoComplete={token||register ? 'new-password' : 'current-password'} required minLength="8" maxLength="128"/></label>
      {register&&!token&&<RegistrationFields load={demoRegistrationDepartments}/>}
      <button disabled={busy}>{token||register ? 'Utwórz konto' : 'Zaloguj się'}</button>
    </form>}
    {!token&&<button className="secondary" disabled={busy} onClick={()=>{setRegister(!register);setMessage('');}}>{register?'Mam już konto':'Załóż konto'}</button>}
    {!token && <details><summary>Dane do testowania</summary>
      <ul>{demoAccounts.map(account=><li key={account.id}>{account.label}<strong>{account.login}</strong></li>)}</ul>
      <p>Hasło kont testowych: <strong>BudzetDemo1</strong></p></details>}
    {!token && <button className="secondary" onClick={recover}>Nie pamiętam hasła</button>}
    <p role="status">{message || notice}</p>{token && <button className="secondary" onClick={cancel}>Zamknij zaproszenie</button>}</section>;
}
