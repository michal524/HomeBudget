import React,{useState} from 'react';
import {defaultAppearance,accents,themes} from '../database/appearance.js';
export const accentOptions={
 green:{label:'Zielony',color:'#17624f'},blue:{label:'Niebieski',color:'#2454a5'},purple:{label:'Fioletowy',color:'#7041a6'},burgundy:{label:'Bordowy',color:'#a52b45'},amber:{label:'Bursztynowy',color:'#a16207'},slate:{label:'Grafitowy',color:'#334155'}
};
export function resolveTheme(theme,prefersDark){return theme==='dark'||(theme==='system'&&prefersDark)?'dark':'light';}
// Only a non-account display preference is cached for anonymous screens.
 // Authenticated settings always come from the current user's own profile.
 const guestKey='HomeBudget:guest-theme:v1';
 function guestTheme(){try{const value=localStorage.getItem(guestKey);return themes.includes(value)?value:defaultAppearance.theme;}catch{return defaultAppearance.theme;}}
 export function useAppearance(appearance){
 const authenticated=Boolean(appearance&&themes.includes(appearance.theme));
 const theme=authenticated?appearance.theme:guestTheme();
 const accent=accents.includes(appearance?.accent)?appearance.accent:defaultAppearance.accent;
 React.useLayoutEffect(()=>{
  if(authenticated){try{localStorage.setItem(guestKey,theme);}catch{}}
  const media=window.matchMedia('(prefers-color-scheme: dark)');
  const apply=()=>{const root=document.documentElement;root.dataset.theme=resolveTheme(theme,media.matches);root.dataset.accent=accent;root.dataset.themePreference=theme;
   document.querySelector('meta[name="theme-color"]')?.setAttribute('content',root.dataset.theme==='dark'?'#191919':'#f3f6f8');};
  apply();
  if(theme==='system')media.addEventListener('change',apply);
  return ()=>{media.removeEventListener('change',apply);};
 },[theme,accent,authenticated]);
}

export function AppearanceSettings({appearance,save}){
 const saved=appearance||defaultAppearance;
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function apply(next){
  if(busy|| (next.theme===saved.theme&&next.accent===saved.accent))return;
  setBusy(true);setMessage('');
  try{await save(next);setMessage('Zapisano ustawienia wyglądu.');}
  catch(error){setMessage(error.message||'Nie udało się zapisać ustawień.');}
  finally{setBusy(false);}
 }
 return <section className="request-form appearance-settings" aria-label="Ustawienia wyglądu">
  <h2>Wygląd</h2>
  <div className="appearance-compact">
   <label>Motyw<select aria-label="Motyw" name="theme" value={saved.theme} disabled={busy} onChange={e=>apply({...saved,theme:e.target.value})}><option value="light">Jasny</option><option value="dark">Ciemny</option><option value="system">Systemowy</option></select></label>
   <label>Kolor akcentu<span className="accent-select"><i style={{backgroundColor:accentOptions[saved.accent]?.color}} aria-hidden="true"/><select aria-label="Kolor akcentu" name="accent" value={saved.accent} disabled={busy} onChange={e=>apply({...saved,accent:e.target.value})}>{Object.entries(accentOptions).map(([id,opt])=><option key={id} value={id}>{opt.label}</option>)}</select></span></label>
   <button className="secondary appearance-reset" type="button" disabled={busy||(saved.theme===defaultAppearance.theme&&saved.accent===defaultAppearance.accent)} onClick={()=>apply(defaultAppearance)}>Przywróć domyślny</button>
  </div>
  <p role="status">{busy?'Zapisywanie…':message}</p>
 </section>;
}
