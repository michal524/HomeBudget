import React,{useId,useState} from 'react';
export function AuthPassword({register=false}){
 const id=useId(),[shown,setShown]=useState(false);
 return <div className="auth-password-field"><label htmlFor={id}>Hasło</label><div className="auth-password-wrap">
 <input id={id} name="password" type={shown?'text':'password'} autoComplete={register?'new-password':'current-password'} required minLength={8} maxLength={128}/>
 <button type="button" className="secondary password-toggle" aria-label={shown?'Ukryj hasło':'Pokaż hasło'} aria-pressed={shown} onClick={()=>setShown(v=>!v)}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{shown&&<path d="m3 3 18 18"/>}</svg></button></div>
 {register&&<small>Co najmniej 8 znaków.</small>}</div>;
}
