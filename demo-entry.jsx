import React, { useEffect, useState } from 'react';
import {AuthPassword} from './ui/AuthFields.jsx';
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
  return <section className={'account auth-account '+(register?'auth-register':'auth-login')}><div className="auth-intro"><span className="auth-kicker">Wersja demonstracyjna</span><h2>{token ? 'Rejestracja z zaproszenia' : register?'Nowe konto pracownika':'Zaloguj się'}</h2><p>{register?'Wypełnij formularz, aby utworzyć konto.':token?'Utwórz konto z zaproszenia.':'Otwórz swój panel organizacji.'}</p></div>
    {department && <p>Twój dział: <strong>{department}</strong></p>}
    {(!token || department) && <form className="auth-form" onSubmit={submit}>
      <label>Login<input name="login" autoComplete="username" required minLength="3" maxLength="48"/></label>
      <AuthPassword key={String(token||register)} register={Boolean(token||register)}/>
      {register&&!token&&<RegistrationFields load={demoRegistrationDepartments}/>}
      <button disabled={busy}>{token||register ? 'Utwórz konto' : 'Zaloguj się'}</button>
    </form>}
    {!token&&<div className="auth-links"><span>{register?'Masz już konto?':'Nie masz jeszcze konta?'}</span><button type="button" className="secondary auth-link" disabled={busy} onClick={()=>{setRegister(!register);setMessage('');}}>{register?'Mam już konto':'Załóż konto'}</button></div>}
    {!token && !register && <details className="demo-credentials"><summary>Dane do testowania</summary>
      <ul>{demoAccounts.map(account=><li key={account.id}>{account.label}<strong>{account.login}</strong></li>)}</ul>
      <p>Hasło kont testowych: <strong>BudzetDemo1</strong></p></details>}
    {!token && !register && <button type="button" className="secondary auth-recover" onClick={recover}>Nie pamiętam hasła</button>}
    <p className="auth-message" role="status">{message || (!register?notice:'')}</p>{token && <button className="secondary" onClick={cancel}>Zamknij zaproszenie</button>}</section>;
}
