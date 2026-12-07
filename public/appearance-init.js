// Restore only the device's last theme before the UI mounts (no account data).
try {
 const t=localStorage.getItem('HomeBudget:guest-theme:v1');
 const theme=['light','dark','system'].includes(t)?t:'light';
 document.documentElement.dataset.theme=theme==='dark'||(theme==='system'&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light';
 document.documentElement.dataset.accent='green';
 document.documentElement.dataset.themePreference=theme;
} catch {}
