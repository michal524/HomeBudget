import React,{useEffect,useState} from 'react';
import {defaultAppearance,accents,themes} from '../database/appearance.js';
export const accentOptions={
 green:{label:'Zielony',color:'#17624f'},blue:{label:'Niebieski',color:'#2454a5'},purple:{label:'Fioletowy',color:'#7041a6'},burgundy:{label:'Bordowy',color:'#a52b45'},amber:{label:'Bursztynowy',color:'#a16207'},slate:{label:'Grafitowy',color:'#334155'}
};
export function resolveTheme(theme,prefersDark){return theme==='dark'||(theme==='system'&&prefersDark)?'dark':'light';}
export function useAppearance(appearance){
 const theme=themes.includes(appearance?.theme)?appearance.theme:defaultAppearance.theme;
 const accent=accents.includes(appearance?.accent)?appearance.accent:defaultAppearance.accent;
 React.useLayoutEffect(()=>{
  const media=window.matchMedia('(prefers-color-scheme: dark)');
  const apply=()=>{const root=document.documentElement;root.dataset.theme=resolveTheme(theme,media.matches);root.dataset.accent=accent;root.dataset.themePreference=theme;
   document.querySelector('meta[name="theme-color"]')?.setAttribute('content',root.dataset.theme==='dark'?'#111827':accentOptions[accent].color);};
  apply();
  if(theme==='system')media.addEventListener('change',apply);
  return ()=>{media.removeEventListener('change',apply);};
 },[theme,accent]);
}
export function AppearanceSettings({appearance,save}){
 const saved=appearance||defaultAppearance;
 const [theme,setTheme]=useState(saved.theme),[accent,setAccent]=useState(saved.accent),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[systemDark,setSystemDark]=useState(()=>window.matchMedia('(prefers-color-scheme: dark)').matches);
 useEffect(()=>{setTheme(saved.theme);setAccent(saved.accent);},[saved.theme,saved.accent]);
 useEffect(()=>{const media=window.matchMedia('(prefers-color-scheme: dark)');const sync=()=>setSystemDark(media.matches);media.addEventListener('change',sync);sync();return()=>media.removeEventListener('change',sync);},[]);
 const changed=theme!==saved.theme||accent!==saved.accent;
 async function apply(e){e.preventDefault();setBusy(true);setMessage('');try{await save({theme,accent});setMessage('Zapisano ustawienia wyglądu.');}catch(error){setMessage(error.message||'Nie udało się zapisać ustawień.');}finally{setBusy(false);}}
 return <section className="request-form appearance-settings" aria-label="Ustawienia wyglądu">
 <h2>Ustawienia wyglądu</h2><p>Wybierz motyw i kolor akcentu. Ustawienia dotyczą wyłącznie Twojego konta i zostaną zapamiętane po wylogowaniu.</p>
 <form onSubmit={apply}><fieldset className="appearance-field"><legend>Motyw aplikacji</legend><div className="theme-options">{[['light','Jasny','Jasne tło'],['dark','Ciemny','Ciemne tło'],['system','Systemowy','Zgodny z ustawieniami urządzenia']].map(([value,label,desc])=><label key={value} className="appearance-option"><input type="radio" name="theme" value={value} checked={theme===value} disabled={busy} onChange={()=>setTheme(value)}/><span><strong>{label}</strong><small>{desc}</small></span></label>)}</div></fieldset>
 <fieldset className="appearance-field"><legend>Kolor akcentu</legend><div className="accent-options">{Object.entries(accentOptions).map(([value,option])=><label key={value} className="appearance-option"><input type="radio" name="accent" value={value} checked={accent===value} disabled={busy} onChange={()=>setAccent(value)}/><span className="accent-swatch" style={{backgroundColor:option.color}} aria-hidden="true"/><strong>{option.label}</strong></label>)}</div></fieldset>
 <div className="appearance-preview" data-theme={resolveTheme(theme,systemDark)} data-accent={accent} aria-label="Podgląd wyglądu"><div className="preview-top"><strong>Budżet Twojej Organizacji</strong><small>Podgląd motywu</small></div><div className="preview-content"><strong>Przegląd finansów</strong><div className="preview-cards"><div><small>Budżet przykładowy</small><b>100 000 zł</b></div><div><small>Dostępne środki</small><b>75 000 zł</b></div></div><div className="preview-button">Analizy finansowe</div></div></div>
 <div className="tool-actions appearance-actions"><button disabled={busy||!changed}>Zapisz wygląd</button><button type="button" className="secondary" disabled={busy} onClick={()=>{setTheme(defaultAppearance.theme);setAccent(defaultAppearance.accent);setMessage('');}}>Przywróć domyślny</button></div><p role="status" className="wide-field">{message}</p></form></section>;
}
