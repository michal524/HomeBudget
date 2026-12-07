import React,{useState} from 'react';
const labels={verify:'Zweryfikuj adres',enable:'Włącz dodatkową weryfikację',disable:'Wyłącz dodatkową weryfikację'};
export function MailSecurity({status,contact,start,finish}){
 const [purpose,setPurpose]=useState(''),[challenge,setChallenge]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState(''),[codes,setCodes]=useState([]);
 function open(p){setPurpose(p);setChallenge('');setError('');setMessage('');}
 async function send(e){e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget));setBusy(true);setError('');try{
 const result=await start({purpose,email:v.email,currentPassword:v.currentPassword});setChallenge(result.challenge);
 }catch(e){setError(e.message);}finally{setBusy(false);}}
 async function confirm(e){e.preventDefault();const v=Object.fromEntries(new FormData(e.currentTarget));setBusy(true);setError('');try{
 const result=await finish({purpose,challenge,code:v.code.trim()});
 setCodes(result.recoveryCodes||[]);setPurpose('');setChallenge('');setMessage(purpose==='verify'?'Adres e-mail zweryfikowany.':purpose==='enable'?'Włączono dodatkową weryfikację.':'Wyłączono dodatkową weryfikację.');
 }catch(e){setError(e.message);}finally{setBusy(false);}}
 return <section className="request-form mail-security" aria-label="Poczta i dodatkowa weryfikacja">
 <h2>Poczta i dodatkowa weryfikacja</h2>
 {!status?<p>Wersja demonstracyjna działa w przeglądarce i nie wysyła prawdziwej poczty. Skorzystaj z lokalnej instalacji serwerowej.</p>:<>
 <dl className="audit-facts"><div><dt>Konfiguracja poczty</dt><dd>{status.configured?'Skonfigurowana (dostarczenie wymaga internetu)':'Brak konfiguracji SMTP'}</dd></div><div><dt>Adres bezpieczeństwa</dt><dd>{status.verified?status.email+' · Zweryfikowany':'Niezweryfikowany'}</dd></div><div><dt>Kod przy logowaniu</dt><dd>{status.loginCodes?'Włączony':'Wyłączony'}</dd></div>{status.loginCodes&&<div><dt>Pozostałe kody awaryjne</dt><dd>{status.recoveryCount}</dd></div>}</dl>
 <p>Adres bezpieczeństwa jest niezależny od danych kontaktowych. Służy do odzyskiwania hasła i dodatkowej weryfikacji. Zmiana adresu wymaga potwierdzenia nowego adresu; przy włączonym kodzie logowania najpierw wyłącz tę ochronę.</p>
 {!status.configured&&<p className="role-notice">Administrator instalacji musi skonfigurować konto Gmail. Kody awaryjne nadal działają podczas braku internetu.</p>}
 {status.loginCodes&&status.recoveryCount<=2&&<p className="role-notice">Masz mało kodów awaryjnych. Jeżeli masz dostęp do poczty, wyłącz i ponownie włącz ochronę, aby uzyskać nowy zestaw kodów.</p>}
 <div className="tool-actions">{!status.loginCodes&&<button type="button" className="secondary" disabled={busy||!status.configured} onClick={()=>open('verify')}>{status.verified?'Zmień zweryfikowany adres':'Zweryfikuj adres e-mail'}</button>}{status.verified&&<button type="button" disabled={busy||!status.configured} onClick={()=>open(status.loginCodes?'disable':'enable')}>{labels[status.loginCodes?'disable':'enable']}</button>}</div>
 {purpose&&!challenge&&<form key={purpose} className="event-form" onSubmit={send}><h3>{labels[purpose]}</h3>{purpose==='verify'&&<label>Adres do odzyskiwania<input type="email" name="email" required maxLength="254" defaultValue={status.email||contact||''}/></label>}<label>Aktualne hasło konta<input type="password" name="currentPassword" autoComplete="current-password" minLength="8" maxLength="128" required/></label><button disabled={busy}>Wyślij kod e-mail</button><button type="button" className="secondary" disabled={busy} onClick={()=>setPurpose('')}>Anuluj</button></form>}
 {purpose&&challenge&&<form className="event-form" onSubmit={confirm}><h3>Potwierdź kod z wiadomości</h3><p className="wide-field">Kod ma 8 cyfr i jest ważny przez 5 minut. Masz 5 prób.</p><label>Kod potwierdzający<input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{8}" maxLength="8" required/></label><button disabled={busy}>Potwierdź kod</button><button type="button" className="secondary" disabled={busy} onClick={()=>{setChallenge('');setPurpose('');}}>Anuluj</button></form>}
 {codes.length>0&&<div className="mail-recovery-codes"><h3>Kody awaryjne – zapisz teraz</h3><p>Każdy z poniższych kodów działa tylko raz, wraz z hasłem do konta. Zapisz je w bezpiecznym miejscu poza aplikacją. Nie będzie można wyświetlić ich ponownie.</p><ul>{codes.map(code=><li key={code}><code>{code}</code></li>)}</ul><button type="button" className="secondary" onClick={()=>setCodes([])}>Zapisano kody – ukryj</button></div>}
 <p role="status">{busy?'Przetwarzanie…':message}</p><p role="alert">{error}</p>
 </>}</section>;
}
