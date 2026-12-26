// Theme preference belongs to this browser, not the shared itinerary.
(() => {
 const key='dez-europa-theme';
 const media=window.matchMedia('(prefers-color-scheme: dark)');
 let preference;
 try{preference=localStorage.getItem(key);}catch{}
 if(!['light','dark'].includes(preference))preference=null;
 let current=preference||(media.matches?'dark':'light');
 const root=document.documentElement;
 const apply=(theme,notify=false)=>{
  current=theme;
  root.dataset.theme=theme;
  const button=document.getElementById('themeToggle');
  if(button){
   const dark=theme==='dark';
   const label=dark?'Ativar modo claro':'Ativar modo escuro';
   button.setAttribute('aria-pressed',String(dark));
   button.setAttribute('aria-label',label);
   button.title=label;
  }
  if(notify)window.dispatchEvent(new CustomEvent('site-theme-change',{detail:theme}));
 };
 apply(current);
 document.addEventListener('DOMContentLoaded',()=>{
  apply(current);
  document.getElementById('themeToggle')?.addEventListener('click',()=>{
   preference=current==='dark'?'light':'dark';
   try{localStorage.setItem(key,preference);}catch{}
   apply(preference,true);
  });
 });
 media.addEventListener('change',e=>{if(!preference)apply(e.matches?'dark':'light',true);});
})();
