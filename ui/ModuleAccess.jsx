import React,{useState} from 'react';
import {moduleGroups,moduleKeys} from '../database/modules.js';
export function ModuleAccess({user,save}){
 const s=user.modules;
 const [draft,setDraft]=useState(s.grants.filter(k=>moduleKeys.includes(k))),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const [revision,setRevision]=useState(s.revision);
 async function submit(e){
  e.preventDefault();setBusy(true);setMessage('');setError('');
  try{await save(user.id,{grants:draft,expectedRevision:revision});setRevision(r=>r+1);setMessage('Zapisano dostęp do modułów.');}catch(e){setError(e.message);}finally{setBusy(false);}
 }
 if(user.role==='admin')return <p className="role-notice">Administrator ma stały pełny dostęp, w tym do zarządzania kontami.</p>;
 return <form className="module-access-form" onSubmit={submit}><fieldset><legend>Dostęp do modułów</legend>
 <p>{s.reviewed?'Dostosuj dostęp dla tego konta.':'Nowe konto – oczekuje na nadanie dostępu.'} Rola i zakres danych nadal ograniczają dostępne operacje. Strona główna, profil i dostępność pozostają dostępne.</p>
 <div className="tool-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setDraft([...moduleKeys])}>Zaznacz wszystkie moduły</button><button type="button" className="secondary" disabled={busy} onClick={()=>setDraft([])}>Odznacz wszystkie moduły</button><span>{draft.length} / {moduleKeys.length}</span></div>
 <div className="module-access-grid">{moduleGroups.map(([group,items])=><fieldset key={group}><legend>{group}</legend>{items.map(([id,label])=><label key={id}><input type="checkbox" checked={draft.includes(id)} disabled={busy} onChange={e=>setDraft(old=>e.target.checked?[...old,id]:old.filter(k=>k!==id))}/>{label}</label>)}</fieldset>)}</div>
 <small>Faktury mogą wymagać wyboru kontrahenta (bez jego danych kontaktowych). Korekta finansowa wymaga także dostępu do historii decyzji. Zgłoszenie wydatku zawiera podstawowy stan własnego budżetu.</small>
 <button disabled={busy}>Zapisz dostęp do modułów</button><p role="status">{message}</p><p role="alert">{error}</p></fieldset></form>;
}
