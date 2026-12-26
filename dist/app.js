import {CITIES,SOURCES,PRESETS,MODE_LABELS,ROUTES} from './catalog.js';
import {DEFAULTS,preset,normalize,citiesFor,compute,moveStop,uid,encodePlan,decodePlan,STAY_LABELS,stayEstimatesFor} from './model.js';
import {RouteMap} from './map.js';
import {RouteSorter} from './sortable.js';

const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=(n,d=0)=>Number(n||0).toLocaleString('pt-PT',{style:'currency',currency:'EUR',minimumFractionDigits:d,maximumFractionDigits:d});
const dateFmt=(d,full=false)=>new Intl.DateTimeFormat('pt-PT',{day:'numeric',month:'short',...(full?{year:'numeric'}:{}),timeZone:'UTC'}).format(new Date(d+'T00:00:00Z')).replace(/\./g,'');
const hours=h=>{const m=Math.round(h*60);return Math.floor(m/60)+'h'+(m%60?String(m%60).padStart(2,'0'):'')};
const source=(id,label)=>SOURCES[id]?'<a href="'+esc(SOURCES[id][1])+'" target="_blank" rel="noopener">'+esc(label||SOURCES[id][0])+'</a>':'';

// Crisp monochrome inline SVGs for UI chrome (country flags remain real emoji flags)
const SVG={
 flight:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/></svg>',
 rail:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="16" height="15" rx="3"/><path d="M4 11h16"/><path d="M12 3v8"/><path d="m8 18-2 3"/><path d="m16 18 2 3"/><circle cx="9" cy="14.5" r="0.8" fill="currentColor"/><circle cx="15" cy="14.5" r="0.8" fill="currentColor"/></svg>',
 bus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="14" rx="2"/><path d="M4 11h16"/><path d="M8 18v2"/><path d="M16 18v2"/><circle cx="8" cy="14.5" r="0.8" fill="currentColor"/><circle cx="16" cy="14.5" r="0.8" fill="currentColor"/></svg>',
 manual:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>',
 auto:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z"/></svg>',
 moon:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
 home:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg>',
 edit:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>',
 up:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="18 15 12 9 6 15"/></svg>',
 down:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>',
 close:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
 wallet:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>',
 users:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
 calendar:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>',
 clock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
 warn:'<svg class="alert-badge" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
 info:'<svg class="alert-badge" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
 ok:'<svg class="alert-badge" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>'
};

const iconKey=m=>m==='nightbus'?'bus':m==='nightrail'?'rail':(SVG[m]?m:'manual');
function transportIcon(mode){
 const overnight=['nightbus','nightrail'].includes(mode);
 return '<span class="leg-icon '+mode+'" aria-hidden="true">'+SVG[iconKey(mode)]+(overnight?'<span class="night-moon-dot">'+SVG.moon+'</span>':'')+'</span>';
}

// Client-side deep-link generator (matches server.mjs so static hosting also works seamlessly)
function buildPlatformLinks({name,country,checkin,checkout,people=10}){
 const place=[name,country].filter(Boolean).join(', '),qPlace=encodeURIComponent(place);
 const slug=encodeURIComponent([name,country].filter(Boolean).join('--'));
 const half=Math.max(1,Math.ceil(people/2)),rooms=Math.max(1,Math.ceil(people/2));
 const bookingBase='https://www.booking.com/searchresults.pt-pt.html?ss='+qPlace+'&checkin='+encodeURIComponent(checkin)+'&checkout='+encodeURIComponent(checkout)+'&group_adults='+people+'&no_rooms='+rooms+'&group_children=0';
 return {
  airbnbFull:'https://www.airbnb.pt/s/'+slug+'/homes?checkin='+encodeURIComponent(checkin)+'&checkout='+encodeURIComponent(checkout)+'&adults='+Math.min(16,people),
  airbnbSplit:'https://www.airbnb.pt/s/'+slug+'/homes?checkin='+encodeURIComponent(checkin)+'&checkout='+encodeURIComponent(checkout)+'&adults='+half,
  airbnbSplitGuests:half,
  bookingAll:bookingBase,
  bookingHostels:bookingBase+'&nflt=ht_id%3D203',
  bookingApartments:bookingBase+'&nflt=ht_id%3D201',
  hostelworld:'https://www.hostelworld.com/s?q='+qPlace+'&dateFrom='+encodeURIComponent(checkin)+'&dateTo='+encodeURIComponent(checkout)+'&number_of_guests='+people,
  googleHotels:'https://www.google.com/travel/search?q='+encodeURIComponent('alojamento em '+place)+'&hl=pt-PT&gl=pt'
 };
}

const SEG_COLORS=['#d8552b','#0f766e','#2563eb','#7c4dff','#c26a0c','#2f855a','#b83280','#0284c7'];
const fields=[['hostel','Hostel','€/noite'],['food','Alimentação','€/dia'],['local','Transporte local','€/dia'],['activity','Atividades','€/dia'],['night','Vida noturna','€/saída']];
const cats=[['transport','Transporte interurbano','#2563eb'],['baggage','Bagagem e aeroportos','#60a5fa'],['hostel','Alojamento','#0f766e'],['food','Alimentação','#e09f3e'],['local','Transportes locais','#6da367'],['activity','Visitas e atividades','#7b61b8'],['night','Vida noturna','#d8552b'],['other','Seguro, ETA e extras','#8a9ba9']];
const stateKey='dez-europa-plan-v2',savedKey='dez-europa-saved-v2',shortlistKey='dez-europa-shortlist-v2',nickKey='dez-europa-nick';
const loadLocal=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};

let state=normalize(loadLocal(stateKey,preset('balanced')));
let savedRaw=loadLocal(savedKey,[]),saved=Array.isArray(savedRaw)?savedRaw.filter(x=>x&&x.state&&x.id).slice(0,60):[];
let shortlistRaw=loadLocal(shortlistKey,[]),shortlist=Array.isArray(shortlistRaw)?shortlistRaw.filter(x=>x&&x.id&&x.city):[];
let nickname=(()=>{try{return localStorage.getItem(nickKey)||'Amigo'}catch{return 'Amigo'}})();
const clientId=uid();
const proposalOwnerKey='dez-europa-proposal-owner-v1';
// Keep the credential separate from plan exports and public data. Never derive
// it from a nickname or send it to external accommodation platforms.
function proposalOwnerToken(){
 try{
  let token=localStorage.getItem(proposalOwnerKey);
  if(!/^[a-f0-9]{64}$/.test(token||'')){
   token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
   localStorage.setItem(proposalOwnerKey,token);
  }
  return localStorage.getItem(proposalOwnerKey);
 }catch{return null;}
}
function proposalHeaders(json=false){
 const headers=json?{'Content-Type':'application/json'}:{};
 const token=proposalOwnerToken();
 if(token)headers['X-Proposal-Owner']=token;
 return headers;
}
function canDeleteSaved(item){
 return serverInfo.connected?item?.canDelete===true:!item?.shared;
}

let page='planner',scope='person',model,toastTimer,undoState=null,map,sorter;
let serverInfo={connected:false,authRequired:false,locked:false,livePricing:false,provider:'local',revision:0};
let eventSource=null;
let syncTimer=null,syncRunning=false,syncRequested=false,syncProblem='';
let staysStopId=null,staysFilter='all',staysSplit=false,staysSort='rec',staysSearchSeq=0,staysLastData=null,staysLoading=false;
let savedAuthorFilter='all',savedSort='recent';
const compareIds=new Set();

const AUTHOR_COLORS=['#d8552b','#0f766e','#2563eb','#7c4dff','#c26a0c','#2f855a','#b83280','#0284c7','#9333ea','#b45309'];
function authorColor(name){
 const s=String(name||'Grupo').toLowerCase().trim();
 let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))>>>0;
 return AUTHOR_COLORS[h%AUTHOR_COLORS.length];
}
function authorBadge(name){
 const label=String(name||'Grupo').trim()||'Grupo';
 const initial=label.charAt(0).toUpperCase();
 return '<span class="author-pill"><span class="author-avatar" style="background:'+authorColor(label)+'">'+esc(initial)+'</span>'+esc(label)+'</span>';
}
function savedDateFmt(iso){
 if(!iso)return '';
 try{return new Intl.DateTimeFormat('pt-PT',{day:'numeric',month:'short'}).format(new Date(iso)).replace(/\./g,'');}catch{return '';}
}

window.addEventListener('site-theme-change',e=>map?.setTheme(e.detail));
let imported=false;
if(location.hash.startsWith('#plan=')){
 try{state=decodePlan(location.hash.slice(6));imported=true;history.replaceState(null,'',location.pathname+location.search)}catch{/* keep last valid plan */}
}else if(['#stays','#catalog','#saved','#guide'].includes(location.hash)){
 page=location.hash.slice(1);
}

// The itinerary is a private draft. Only explicitly published proposals and
// accommodation favorites are shared with the group.
function persist(){
 try{
  localStorage.setItem(stateKey,JSON.stringify(state));
  localStorage.setItem(savedKey,JSON.stringify(saved));
  localStorage.setItem(shortlistKey,JSON.stringify(shortlist));
 }catch{}
}

function scheduleSync(delay=0){
 syncRequested=true;
 clearTimeout(syncTimer);
 syncTimer=setTimeout(syncGroup,delay);
}

async function syncGroup(){
 if(!serverInfo.connected||serverInfo.locked||syncRunning)return;
 clearTimeout(syncTimer);syncRequested=false;syncRunning=true;
 try{
  const res=await fetch('/api/group',{cache:'no-store',headers:proposalHeaders()});
  if(res.status===401){lockForAuth();return;}
  if(!res.ok)throw new Error('sync');
  const data=await res.json();
  if(!data.ok)throw new Error('sync');
  // Never read data.plan into the personal editor, even on reconnect.
  if(data.revision>=serverInfo.revision){
   const before=JSON.stringify([saved,shortlist]);
   serverInfo.revision=data.revision;
   if(Array.isArray(data.saved))saved=data.saved.filter(x=>x&&x.id&&x.state);
   if(Array.isArray(data.shortlist))shortlist=data.shortlist;
   persist();
   if(before!==JSON.stringify([saved,shortlist])&&['saved','stays'].includes(page))render(false);
   $('savedCount').textContent=saved.length?saved.length:'';
   if($('shortlistCount'))$('shortlistCount').textContent=shortlist.length?shortlist.length:'';
  }
  syncProblem='';
 }catch{
  syncProblem='Grupo offline';
  if(!serverInfo.locked)scheduleSync(4000);
 }finally{
  syncRunning=false;updateServerBadge();
  if(syncRequested&&!syncProblem&&!serverInfo.locked)scheduleSync();
 }
}
function pullGroupState(){scheduleSync();}

function startSSE(){
 if(eventSource||!serverInfo.connected||serverInfo.locked)return;
 eventSource=new EventSource('/api/events');
 eventSource.addEventListener('connected',pullGroupState);
 eventSource.addEventListener('sync',e=>{
  try{
   const msg=JSON.parse(e.data||'{}');
   if(msg.clientId===clientId)return;
   pullGroupState();
  }catch{}
 });
 eventSource.onerror=()=>{syncProblem='Offline · a reconectar';updateServerBadge();scheduleSync(4000);};
}

function stopSSE(){
 if(eventSource){eventSource.close();eventSource=null;}
}

function lockForAuth(){
 stopSSE();
 serverInfo.locked=true;
 document.body.classList.add('auth-locked');
 updateServerBadge();
 authDialog();
}

async function completeAuthUnlock(){
 const res=await fetch('/api/status',{cache:'no-store'});
 if(!res.ok)return;
 const status=await res.json();
 if(!status?.ok||status.authenticated===false)return;
 serverInfo={
  connected:true,
  authRequired:Boolean(status.authRequired),
  locked:false,
  livePricing:Boolean(status.livePricing),
  provider:status.provider||'osm_overpass',
  revision:status.revision||1
 };
 document.body.classList.remove('auth-locked');
 updateServerBadge();
 await syncGroup();
 if(page==='stays'){staysLastData=null;fetchStaysForCurrentStop();}
 if(document.readyState==='complete')setTimeout(startSSE,350);
 else window.addEventListener('load',()=>setTimeout(startSSE,350),{once:true});
}

async function initServerSync(){
 try{
  const res=await fetch('/api/status',{cache:'no-store'});
  if(!res.ok)return;
  const status=await res.json();
  if(!status?.ok)return;
  serverInfo.connected=true;
  serverInfo.authRequired=Boolean(status.authRequired);
  if(status.authRequired&&!status.authenticated){
   lockForAuth();
   return;
  }
  await completeAuthUnlock();
 }catch{/* running in static/GitHub Pages mode */}
}

function updateServerBadge(){
 const badge=$('serverBadge');if(!badge)return;
 badge.classList.toggle('hidden',!serverInfo.connected);
 badge.classList.toggle('locked',Boolean(serverInfo.locked));
 if(serverInfo.connected){
  $('serverBadgeText').textContent=serverInfo.locked?'Bloqueado':syncProblem||'Grupo · '+nickname;
  badge.title=serverInfo.locked?'Introduz a palavra-passe do grupo':'Ligado ao servidor do grupo ('+(serverInfo.livePricing?'Google Hotels ao vivo':'OpenStreetMap + links diretos')+') — clica para definições';
 }
}

function authDialog(){
 openModal('Acesso do grupo','Este planeador privado está protegido por palavra-passe contra acessos externos e bots.',
  '<form id="authForm" class="modal-pad modal-form">'+
   '<div id="authError" class="auth-error hidden"></div>'+
   '<label class="field">O teu nome (para votos e favoritos)<input type="text" name="nick" maxlength="30" required value="'+esc(nickname==='Amigo'?'':nickname)+'" placeholder="Ex.: Marcelo" autocomplete="name"></label>'+
   '<label class="field">Palavra-passe do grupo<input type="password" name="password" id="authPass" required placeholder="Introduz a palavra-passe..." autocomplete="current-password"></label>'+
   '<div class="modal-note">A sessão fica guardada neste navegador durante 60 dias para não precisares de voltar a introduzir a palavra-passe.</div>'+
   '<div class="modal-actions"><button class="btn primary block" type="submit" id="authSubmit">Entrar no planeador</button></div>'+
  '</form>');
 $('modalClose').classList.add('hidden');
 setTimeout(()=>$('authPass')?.focus(),30);
 $('authForm').onsubmit=async e=>{
  e.preventDefault();
  const f=new FormData(e.target);
  const errBox=$('authError'),btn=$('authSubmit');
  errBox.classList.add('hidden');
  btn.disabled=true;
  try{
   const res=await fetch('/api/auth/login',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({password:f.get('password')})
   });
   const data=await res.json();
   if(!res.ok||!data.ok){
    errBox.textContent=data?.error||'Palavra-passe incorreta.';
    errBox.classList.remove('hidden');
    $('authPass').select();
    btn.disabled=false;
    return;
   }
   nickname=(f.get('nick')||'').toString().trim().slice(0,30)||'Amigo';
   try{localStorage.setItem(nickKey,nickname);}catch{}
   serverInfo.locked=false;
   $('modalClose').classList.remove('hidden');
   closeModal();
   await completeAuthUnlock();
   toast('Bem-vindo, '+nickname+'!');
  }catch{
   errBox.textContent='Não foi possível contactar o servidor.';
   errBox.classList.remove('hidden');
   btn.disabled=false;
  }
 };
}

function serverSettingsDialog(){
 if(serverInfo.locked){authDialog();return;}
 openModal('Servidor privado do grupo','O teu itinerário fica neste dispositivo. Só as propostas que guardas para o grupo e os favoritos de alojamento são partilhados.',
  '<form id="nickForm" class="modal-pad modal-form">'+
   '<label class="field">O teu nome (para votos e favoritos)<input type="text" name="nick" maxlength="30" required value="'+esc(nickname)+'" placeholder="Ex.: Marcelo"></label>'+
   '<div class="modal-note"><strong>Pesquisa de alojamentos:</strong> '+(serverInfo.livePricing?'Preços e fotos ao vivo ativos via <b>Google Hotels & Vacation Rentals (SerpApi)</b>.':'Diretório de propriedades reais ativo via <b>OpenStreetMap Overpass</b> + links diretos Airbnb/Booking/Hostelworld. Para ativar preços e fotos em tempo real, define <code>SERPAPI_KEY</code> no ficheiro <code>.env</code>.')+'<br><strong>Proteção anti-bot:</strong> '+(serverInfo.authRequired?'Palavra-passe do grupo ativa (sessão de 60 dias).':'Sem palavra-passe configurada (define <code>GROUP_PASSWORD</code> no <code>.env</code>).')+'</div>'+
   '<div class="modal-actions">'+(serverInfo.authRequired?'<button class="btn danger" type="button" id="logoutBtn">Terminar sessão</button>':'')+'<button class="btn primary" type="submit">Guardar nome</button></div>'+
  '</form>');
 if($('logoutBtn'))$('logoutBtn').onclick=async()=>{
  await fetch('/api/auth/logout',{method:'POST'}).catch(()=>{});
  closeModal();
  lockForAuth();
  toast('Sessão terminada.');
 };
 $('nickForm').onsubmit=e=>{
  e.preventDefault();
  nickname=(new FormData(e.target).get('nick')||'').toString().trim().slice(0,30)||'Amigo';
  try{localStorage.setItem(nickKey,nickname);}catch{}
  updateServerBadge();closeModal();if(page==='stays')renderStays();
  toast('Nome atualizado para '+nickname+'.');
 };
}

function toast(message,undo=false){
 $('toast').innerHTML=esc(message)+(undo?' <button type="button" id="undoToast">Desfazer</button>':'');
 $('toast').classList.add('visible');
 if(undo)$('undoToast').onclick=()=>{if(undoState){state=undoState;undoState=null;persist();render();toast('Alteração desfeita.')}};
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),undo?6500:3000);
}

function captureFocus(){
 const el=document.activeElement;
 if(!el||!el.closest('#routeList,#budgetBody'))return null;
 if(el.id)return '#'+CSS.escape(el.id);
 if(el.dataset.nightInput)return '[data-night-input="'+CSS.escape(el.dataset.nightInput)+'"]';
 if(el.dataset.act&&el.dataset.id)return '[data-act="'+CSS.escape(el.dataset.act)+'"][data-id="'+CSS.escape(el.dataset.id)+'"]';
 if(el.dataset.leg)return '[data-leg="'+CSS.escape(el.dataset.leg)+'"]';
 return null;
}
function restoreFocus(selector){
 if(!selector)return;
 const el=document.querySelector(selector);
 if(el&&!el.disabled)el.focus({preventScroll:true});
}

function change(fn,message){
 const focusSel=captureFocus();
 undoState=structuredClone(state);
 fn();
 state=normalize(state);
 persist();
 render(false);
 restoreFocus(focusSel);
 if(message)toast(message,true);
}

function showPage(p,focusStopId=null){
 if(!['planner','stays','catalog','saved','guide'].includes(p))return;
 if(focusStopId){staysStopId=focusStopId;staysLastData=null;}
 page=p;
 document.querySelectorAll('main.page').forEach(el=>el.classList.toggle('hidden',el.id!==page));
 document.querySelectorAll('.nav-item').forEach(el=>{
  const active=el.dataset.page===p;
  el.classList.toggle('active',active);
  if(active)el.setAttribute('aria-current','page');
  else el.removeAttribute('aria-current');
 });
 $('crumb').textContent={planner:'O meu itinerário',stays:'Alojamentos',catalog:'Cidades e preços',saved:'Propostas do grupo',guide:'Guias e fontes'}[p];
 window.scrollTo({top:0,behavior:'instant'});
 render(false);
}

function render(saveLocal=true){
 sorter?.cancel();
 model=compute(state);
 if(saveLocal)persist();
 $('savedCount').textContent=saved.length?saved.length:'';
 if($('shortlistCount'))$('shortlistCount').textContent=shortlist.length?shortlist.length:'';
 if(page==='planner')renderPlanner();
 if(page==='stays')renderStays();
 if(page==='catalog')renderCatalog();
 if(page==='saved')renderSaved();
 if(page==='guide')renderGuide();
}

function kpi(label,value,sub,icon,key=false){
 return '<div class="panel kpi '+(key?'key':'')+'"><div class="kpi-top"><div class="kpi-label">'+esc(label)+'</div><span class="kpi-badge" aria-hidden="true">'+SVG[icon]+'</span></div><div class="kpi-value">'+esc(value)+'</div><small>'+esc(sub)+'</small></div>';
}

function syncTitleSizer(val){
 const sizer=$('tripName').closest('.title-sizer');
 if(sizer)sizer.dataset.value=val||' ';
}

function renderPlanner(){
 const {days,hotelNights,transitNights,withMargin,group,end,hours:time}=model,n=model.stops.length;
 const origin=model.cities[state.origin];
 $('tripName').value=state.name;
 syncTitleSizer(state.name);
 $('subtitle').textContent=n?dateFmt(state.date)+' – '+dateFmt(end,true)+' · '+state.people+' viajantes · '+n+' destino'+(n===1?'':'s'):'Escolhe as cidades e constrói o percurso.';

 if($('heroRoute')){
  if(n){
   const parts=['<span class="hero-chip origin">'+esc(origin.flag+' '+origin.name)+'</span>'];
   model.stops.forEach(s=>parts.push('<span class="hero-chip">'+esc(s.c.flag+' '+s.c.name)+' <small>'+s.nights+'n</small></span>'));
   if(state.roundTrip)parts.push('<span class="hero-chip origin">'+esc(origin.flag)+'</span>');
   $('heroRoute').innerHTML=parts.join('<span class="hero-arrow" aria-hidden="true">→</span>');
  }else $('heroRoute').innerHTML='';
 }

 $('summary').innerHTML=
  kpi('Custo por pessoa',money(withMargin),'Inclui '+state.margin+'% de margem','wallet',true)+
  kpi('Total do grupo',money(group),state.people+' pessoas','users')+
  kpi('Duração',days+' dias',hotelNights+' noites estadia · '+transitNights+' em trânsito','calendar')+
  kpi('Tempo em viagem','~'+hours(time),model.legs.length+' ligações · +3h por voo','clock');

 $('date').value=state.date;$('people').value=state.people;$('budget').value=state.budget;
 const originOpts=Object.values(model.cities).sort((a,b)=>a.name.localeCompare(b.name,'pt')).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.flag+' '+c.name)+'</option>').join('');
 if($('origin').dataset.signature!==originOpts){$('origin').innerHTML=originOpts;$('origin').dataset.signature=originOpts}
 $('origin').value=state.origin;

 $('mapLine').textContent=n?origin.name+' · '+model.stops.map(x=>x.c.name).join(' · ')+(state.roundTrip?' · '+origin.name:''):'Seleciona um destino para o mapa.';
 $('routeMap').setAttribute('aria-label','Mapa do percurso: '+$('mapLine').textContent);
 $('routeHint').textContent=n?hotelNights+' noites de estadia, '+transitNights+' em trânsito. Arrasta pelo número para reordenar.':'Adiciona o primeiro destino.';

 $('timelineBar').innerHTML=n?model.stops.map((v,i)=>'<button type="button" class="timeline-seg" data-jump="'+esc(v.id)+'" style="flex:'+v.nights+';background:'+SEG_COLORS[i%SEG_COLORS.length]+'" title="'+esc(v.c.name+': '+v.nights+' noite'+(v.nights!==1?'s':''))+'"><span>'+esc(v.c.name)+'</span><em>'+v.nights+'n</em></button>').join(''):'';

 const legHTML=l=>{
  const label=l.a.id===l.b.id?'Mesmo destino':MODE_LABELS[l.mode];
  const sub=[hours(l.hours)+(l.mode==='flight'?' de voo':''),l.nights?l.nights+' noite'+(l.nights!==1?'s':'')+' em trânsito':null,l.requested==='auto'?'Auto':null].filter(Boolean).join(' · ');
  const tag=l.customPrice?'Manual':l.kind==='model'?'Modelo':l.kind==='reference'?'Ref.':'Manual';
  const tagCls=l.customPrice?'manual':l.kind==='reference'?'ref':'';
  return '<div class="leg"><div class="leg-pill">'+transportIcon(l.mode)+'<div class="leg-title"><strong>'+esc(label)+'</strong><small>'+esc(sub)+'</small></div><span class="leg-source '+tagCls+'" title="Origem da estimativa de preço">'+esc(tag)+'</span><span class="leg-price">'+money(l.total)+'</span><button type="button" class="icon-btn" data-leg="'+esc(l.key)+'" aria-label="Editar ligação '+esc(l.a.name+' a '+l.b.name)+'" title="Editar transporte">'+SVG.edit+'</button></div></div>';
 };

 let html='<div class="terminal"><span class="terminal-mark" aria-hidden="true">'+SVG.home+'</span><strong>'+esc(origin.flag+' '+origin.name)+'</strong><span class="terminal-meta">Partida · '+esc(dateFmt(state.date))+'</span></div>';
 if(!n)html+='<div class="empty" style="margin-top:10px">Adiciona cidades para calcular transportes e alojamento.</div>';
 model.stops.forEach((v,i)=>{
  const sights=v.c.attractions?.length?v.c.attractions.slice(0,2).join(' · '):'';
  const stayTag=v.stayStale?'<span class="stay-Chosen-badge">⚠ Preço desatualizado · '+money(v.stayRate)+'/noite (estimativa)</span>':v.stayName
   ?(v.stayUrl?'<a href="'+esc(v.stayUrl)+'" target="_blank" rel="noopener" class="stay-Chosen-badge">'+esc(v.stayName)+' · '+money(v.stayRate)+'/noite ↗</a>':'<span class="stay-Chosen-badge">'+esc(v.stayName)+' · '+money(v.stayRate)+'/noite</span>')
   :'<span>'+esc(STAY_LABELS[v.stayType]||'Hostel')+' '+money(v.stayRate)+'/noite</span>';
  html+='<div class="route-destination" data-sort-id="'+esc(v.id)+'">'+legHTML(model.legs[i]);
  html+='<article class="stop" id="stop-'+esc(v.id)+'" data-stop="'+esc(v.id)+'">'+
   '<div class="stop-main">'+
    '<button type="button" class="drag stop-number" data-drag="'+esc(v.id)+'" aria-label="Arrastar '+esc(v.c.name)+'" title="Arrastar para reordenar (ou usar setas ↑/↓)"><span class="drag-grip" aria-hidden="true">⠿</span><span aria-hidden="true">'+(i+1)+'</span></button>'+
    '<div class="stop-info"><strong>'+esc(v.c.flag+' '+v.c.name)+'</strong><div class="stop-meta-line"><span>'+esc(v.c.country)+'</span><span class="stop-date">'+esc(dateFmt(v.arrive)+' – '+dateFmt(v.leave))+'</span></div>'+(sights?'<div class="stop-sights" title="'+esc(v.c.attractions.join(' · '))+'">✦ '+esc(sights)+'</div>':'')+'</div>'+
    '<div class="nights-wrap"><small>Noites</small><div class="stepper"><button type="button" data-act="minus" data-id="'+v.id+'" aria-label="Menos uma noite em '+esc(v.c.name)+'" '+(v.nights<=1?'disabled':'')+'>−</button><input type="number" min="1" max="60" aria-label="Noites em '+esc(v.c.name)+'" data-night-input="'+v.id+'" value="'+v.nights+'"><button type="button" data-act="plus" data-id="'+v.id+'" aria-label="Mais uma noite em '+esc(v.c.name)+'" '+(v.nights>=60?'disabled':'')+'>+</button></div></div>'+
    '<div class="stop-cost">'+money(v.total)+'<small>estadia e dia</small></div>'+
   '</div>'+
   '<div class="stop-more">'+
    '<div class="stop-chips">'+stayTag+'<span>·</span><span>'+money(v.c.food+v.c.local+v.c.activity)+'/dia</span><span>·</span><span>'+v.outings+' saída'+(v.outings!==1?'s':'')+'</span></div>'+
    '<div class="stop-foot-actions">'+
     '<button type="button" class="stop-edit-btn" data-act="stays" data-id="'+v.id+'">Alojamentos</button>'+
     '<button type="button" class="stop-edit-btn" data-act="details" data-id="'+v.id+'">Custos</button>'+
     '<button type="button" class="icon-btn" data-act="up" data-id="'+v.id+'" aria-label="Subir '+esc(v.c.name)+'" title="Mover para cima" '+(i===0?'disabled':'')+'>'+SVG.up+'</button>'+
     '<button type="button" class="icon-btn" data-act="down" data-id="'+v.id+'" aria-label="Descer '+esc(v.c.name)+'" title="Mover para baixo" '+(i===n-1?'disabled':'')+'>'+SVG.down+'</button>'+
     '<button type="button" class="icon-btn delete" data-act="remove" data-id="'+v.id+'" aria-label="Remover '+esc(v.c.name)+'" title="Remover destino">'+SVG.close+'</button>'+
    '</div>'+
   '</div>'+
  '</article></div>';
 });
 if(n&&state.roundTrip){
  html+=legHTML(model.legs.at(-1));
  html+='<div class="terminal"><span class="terminal-mark" aria-hidden="true">'+SVG.home+'</span><strong>'+esc(origin.flag+' '+origin.name)+'</strong><span class="terminal-meta">Regresso · '+esc(dateFmt(end))+'</span></div>';
 }
 $('routeList').innerHTML=html;
 renderBudget();renderPass();renderAlerts();

 if(!map){
  map=new RouteMap(
   $('routeMap'),
   id=>{const el=$('stop-'+id);if(el){el.scrollIntoView({block:'center',behavior:'smooth'});el.classList.add('highlight');setTimeout(()=>el.classList.remove('highlight'),1500)}},
   hoverId=>{document.querySelectorAll('.stop.highlight').forEach(el=>el.classList.remove('highlight'));if(hoverId)$('stop-'+hoverId)?.classList.add('highlight')}
  );
 }
 map.set(model,state);
}

/* ── Alojamentos (Stays) Page ─────────────────────────────────────────────── */
function activeStayStop(){
 if(!model.stops.length)return null;
 let found=model.stops.find(s=>s.id===staysStopId);
 if(!found){found=model.stops[0];staysStopId=found.id;}
 return found;
}

async function fetchStaysForCurrentStop(forceRefresh=false){
 const stop=activeStayStop();if(!stop)return;
 const seq=++staysSearchSeq;
 staysLoading=true;
 paintStaysResultsOnly();
 const params=new URLSearchParams({
  city:stop.city,
  name:stop.c.name,
  country:stop.c.country||'',
  lat:stop.c.lat??'',
  lon:stop.c.lon??'',
  hostel:String(stop.c.hostel),
  checkin:stop.arrive,
  checkout:stop.leave,
  people:String(state.people),
  kind:staysFilter,
  split:staysSplit?'1':'0',
  refresh:forceRefresh?'1':'0'
 });
 try{
  const res=await fetch('/api/stays/search?'+params.toString());
  if(res.status===401){lockForAuth();return;}
  if(!res.ok)throw new Error('offline');
  const data=await res.json();
  if(seq!==staysSearchSeq)return;
  if(!data.ok||!Array.isArray(data.items))throw new Error("invalid search");
  staysLastData=data;
 }catch{
  if(seq!==staysSearchSeq)return;
  const links=buildPlatformLinks({name:stop.c.name,country:stop.c.country,checkin:stop.arrive,checkout:stop.leave,people:Number(params.get('people'))});
  const est=stayEstimatesFor(stop.c);
  const rooms=Math.max(1,Math.ceil(Number(params.get('people'))/2));
  staysLastData={
   ok:true,
   provider:'static',
   livePricing:false,
   city:stop.city,
   checkin:stop.arrive,
   checkout:stop.leave,
   nights:stop.nights,
   people:Number(params.get('people')),
   kind:params.get('kind'),split:params.get('split')==='1',
   note:'Modo estático: inicia o servidor privado (node server.mjs) para pesquisar alojamentos em tempo real, ou usa os links diretos abaixo com as datas preenchidas.',
   links,
   items:[
    {id:'st-hostel',title:'Hostels para grupos em '+stop.c.name,kind:'hostel',badge:'Hostel · Grupo',neighborhood:'Dormitório exclusivo 10 camas ou 6+4',amenities:['Quartos de grupo','Zona social'],pricePerPersonNight:est.hostel,totalPersonStay:est.hostel*stop.nights,totalGroupPrice:est.hostel*stop.nights*Number(params.get('people')),unitsLabel:Number(params.get('people'))+' camas',url:links.hostelworld},
    {id:'st-airbnb',title:((params.get('split')==='1')?'2× Apartamentos':'Apartamento inteiro')+' em '+stop.c.name,kind:'airbnb',badge:'Airbnb / Apart.',neighborhood:'Cozinha equipada · ideal para grupo',amenities:['Cozinha','Check-in autónomo'],pricePerPersonNight:est.airbnb,totalPersonStay:est.airbnb*stop.nights,totalGroupPrice:est.airbnb*stop.nights*Number(params.get('people')),unitsLabel:(params.get('split')==='1')?'2 apartamentos':'1 alojamento inteiro',url:(params.get('split')==='1')?links.airbnbSplit:links.airbnbFull},
    {id:'st-hotel',title:'Hotéis 3★ em '+stop.c.name,kind:'hotel',badge:'Hotel 3★',neighborhood:'Quartos duplos ou triplos',amenities:['Casa de banho privada','Receção 24h'],pricePerPersonNight:est.hotel,totalPersonStay:est.hotel*stop.nights,totalGroupPrice:est.hotel*stop.nights*Number(params.get('people')),unitsLabel:rooms+' quartos duplos',url:links.bookingAll}
   ].filter(x=>params.get('kind')==='all'||x.kind===params.get('kind'))
  };
 }finally{
  if(seq===staysSearchSeq){
    staysLoading=false;
    const current=activeStayStop();
    if(!serverInfo.locked&&page==='stays'&&current&&!matchesStaySearch(current,staysLastData))fetchStaysForCurrentStop();
    else paintStaysResultsOnly();
   }
 }
}

function renderStays(){
 const root=$('staysBody');if(!root)return;
 if(!model.stops.length){
  root.innerHTML='<div class="empty">Ainda não tens destinos no teu roteiro. Adiciona cidades no Planeador para pesquisar alojamentos nas datas certas.</div>';
  return;
 }
 const stop=activeStayStop();
 const links=buildPlatformLinks({name:stop.c.name,country:stop.c.country,checkin:stop.arrive,checkout:stop.leave,people:state.people});
 const est=stop.stayOptions||stayEstimatesFor(stop.c);
 const half=links.airbnbSplitGuests,rest=Math.max(1,state.people-half);
 $('staysSub').textContent=state.people+' viajantes · Datas sincronizadas automaticamente com o teu itinerário.';

 const tabsHTML='<div class="stays-stops" role="tablist" aria-label="Destinos do roteiro">'+model.stops.map((s,i)=>{
  const active=s.id===stop.id;
  const rateLabel=s.stayStale?'Preço desatualizado · '+money(s.stayRate)+'/n (est.)':s.stayName?s.stayName+' · '+money(s.stayRate)+'/n':(STAY_LABELS[s.stayType]||'Hostel')+' · '+money(s.stayRate)+'/noite';
  return '<button type="button" role="tab" aria-selected="'+active+'" class="stay-stop-tab '+(active?'active':'')+'" data-stay-stop="'+esc(s.id)+'">'+
   '<strong>'+(i+1)+'. '+esc(s.c.flag+' '+s.c.name)+'</strong>'+
   '<span class="tab-dates">'+esc(dateFmt(s.arrive)+' – '+dateFmt(s.leave))+' · '+s.nights+' noite'+(s.nights!==1?'s':'')+'</span>'+
   '<span class="tab-rate">'+esc(rateLabel)+'</span>'+
  '</button>';
 }).join('')+'</div>';

 const modes=[
  ['hostel','Hostel (Dormitório / Grupo)',est.hostel,'Camas ou quarto exclusivo para '+state.people],
  ['airbnb','Airbnb / Apartamento',est.airbnb,'1 casa grande ou 2× apartamentos ('+half+'+'+rest+')'],
  ['hotel','Hotel 3★ (Quartos duplos)',est.hotel,Math.max(1,Math.ceil(state.people/2))+' quartos duplos/triplos']
 ];
 const overviewHTML='<section class="panel stays-overview">'+
  '<div>'+
   '<h2>Tipo de alojamento em '+esc(stop.c.flag+' '+stop.c.name)+'</h2>'+
   '<p class="muted">'+esc(dateFmt(stop.arrive,true)+' → '+dateFmt(stop.leave,true))+' ('+stop.nights+' noite'+(stop.nights!==1?'s':'')+' · '+state.people+' pessoas)</p>'+
  '</div>'+
  (stop.stayStale?'<div class="active-custom-stay"><span>⚠ O preço de <strong>'+esc(stop.stayName||'alojamento escolhido')+'</strong> não corresponde às datas ou ao grupo atual. O orçamento voltou à estimativa. Pesquisa novamente ou introduz um preço atualizado.</span><button type="button" class="btn secondary" id="clearCustomStay">Limpar seleção</button></div>':stop.stayPrice!=null?
   '<div class="active-custom-stay"><span>✦ Orçamento atual usa alojamento escolhido: <strong>'+esc(stop.stayName||'Personalizado')+'</strong> ('+money(stop.stayRate)+'/noite por pessoa · '+money(stop.stayRate*stop.nights*state.people)+' grupo)</span><button type="button" class="btn secondary" id="clearCustomStay" style="min-height:32px;padding:5px 11px;font-size:12px">Repor estimativa</button></div>':'')+
  '<div class="stays-mode-grid">'+modes.map(([k,title,rate,desc])=>{
   const isSelected=stop.stayPrice==null&&stop.stayType===k;
   return '<button type="button" class="stay-mode-card '+(isSelected?'active':'')+'" data-set-stay-mode="'+k+'">'+
    '<div class="stay-mode-top"><strong>'+esc(title)+'</strong>'+(isSelected?'<span class="stay-mode-check">Ativo</span>':'')+'</div>'+
    '<div class="stay-mode-price">'+money(rate)+' <span>/noite · pessoa</span></div>'+
    '<small>'+money(rate*stop.nights)+' estadia/pessoa · '+money(rate*stop.nights*state.people)+' grupo</small>'+
    '<small>'+esc(desc)+'</small>'+
   '</button>';
  }).join('')+'</div>'+
  '<div class="launchpad">'+
   '<div class="launchpad-head"><strong>Abrir pesquisa com datas e '+state.people+' viajantes preenchidos</strong><small>Check-in '+esc(stop.arrive)+' · Check-out '+esc(stop.leave)+'</small></div>'+
   '<div class="platform-links">'+
    '<a class="plat-btn airbnb" href="'+esc(links.airbnbFull)+'" target="_blank" rel="noopener"><i class="plat-dot"></i> Airbnb · '+state.people+' adultos ↗</a>'+
    (state.people>=4?'<a class="plat-btn airbnb" href="'+esc(links.airbnbSplit)+'" target="_blank" rel="noopener" title="Mais fácil encontrar 2 apartamentos próximos de '+half+' pessoas cada"><i class="plat-dot"></i> Airbnb · 2× Apts ('+half+'+'+rest+') ↗</a>':'')+
    '<a class="plat-btn booking" href="'+esc(links.bookingAll)+'" target="_blank" rel="noopener"><i class="plat-dot"></i> Booking.com · Todos ↗</a>'+
    '<a class="plat-btn booking" href="'+esc(links.bookingApartments)+'" target="_blank" rel="noopener">Booking · Apartamentos ↗</a>'+
    '<a class="plat-btn hostel" href="'+esc(links.bookingHostels)+'" target="_blank" rel="noopener">Booking · Hostels ↗</a>'+
    '<a class="plat-btn hostel" href="'+esc(links.hostelworld)+'" target="_blank" rel="noopener"><i class="plat-dot"></i> Hostelworld ↗</a>'+
    '<a class="plat-btn" href="'+esc(links.googleHotels)+'" target="_blank" rel="noopener">Google Hotels ↗</a>'+
   '</div>'+
  '</div>'+
 '</section>';

 const cityShortlist=shortlist
  .filter(x=>x.city===stop.city)
  .sort((a,b)=>(b.votes?.length||0)-(a.votes?.length||0));

 const shortlistHTML='<section class="panel shortlist-panel">'+
  '<div class="row" style="justify-content:space-between"><div><h2>Favoritos do grupo em '+esc(stop.c.name)+'</h2><p class="muted">'+(cityShortlist.length?cityShortlist.length+' opção(ões) guardadas para comparar e votar.':'Guarda opções da pesquisa abaixo ou cola um link do Airbnb / Booking.')+'</p></div><button type="button" class="btn secondary" id="addManualStayInline">+ Colar link</button></div>'+
  (cityShortlist.length?'<div class="shortlist-grid">'+cityShortlist.map(item=>{
   const voted=(item.votes||[]).includes(nickname);
   const stale=item.checkin!==stop.arrive||item.checkout!==stop.leave||item.people!==state.people;
   const isPicked=stop.stayPrice===item.pricePerPersonNight&&stop.stayName===item.title;
   return '<article class="short-card '+(isPicked?'picked':'')+'">'+
    '<div class="short-top"><div><span class="in-route-pill" style="margin:0 0 4px">'+esc(STAY_LABELS[item.kind]||'Alojamento')+'</span><strong>'+esc(item.title)+'</strong></div><button type="button" class="vote-btn '+(voted?'voted':'')+'" data-vote-short="'+esc(item.id)+'" title="Votos: '+esc((item.votes||[]).join(', ')||'nenhum')+'">♥ '+(item.votes?.length||0)+'</button></div>'+
    '<div class="tabular" style="font-size:14px"><b>'+money(item.pricePerPersonNight)+'</b> <small>/noite por pessoa · '+money(item.totalGroupPrice)+' grupo ('+item.nights+'n'+(item.people?' · '+item.people+' pessoas':'')+')</small></div>'+
    (stale?'<small>⚠ Preço desatualizado ou sem condições verificadas</small>':'')+
    (item.notes?'<small>'+esc(item.notes)+'</small>':'')+
    '<small>Adicionado por '+esc(item.addedBy||'Grupo')+'</small>'+
    '<div class="stay-actions">'+
     '<button type="button" class="btn '+(isPicked?'secondary':'primary')+'" data-apply-short="'+esc(item.id)+'" '+(stale?'disabled title="Pesquisa um preço para as datas atuais"':'')+'>'+(isPicked?'✓ No orçamento':'Usar no roteiro')+'</button>'+
     (item.url?'<a class="btn secondary" href="'+esc(item.url)+'" target="_blank" rel="noopener">Abrir ↗</a>':'')+
     '<button type="button" class="btn danger" style="flex:0 0 34px;padding:0" data-del-short="'+esc(item.id)+'" aria-label="Remover favorito">×</button>'+
    '</div>'+
   '</article>';
  }).join('')+'</div>':'')+
 '</section>';

 const resultsShell='<section class="panel stays-results-panel">'+
  '<div class="stays-toolbar">'+
   '<div class="seg" id="staysKindSeg" role="group" aria-label="Filtrar tipo de alojamento">'+
    [['all','Todos'],['hostel','Hostels'],['airbnb','Airbnb / Apart.'],['hotel','Hotéis']].map(([k,l])=>'<button type="button" data-stay-kind="'+k+'" class="'+(staysFilter===k?'active':'')+'">'+esc(l)+'</button>').join('')+
   '</div>'+
   '<div class="row">'+
    (state.people>=4?'<label class="check" style="font-size:12.5px"><input type="checkbox" id="staysSplitToggle" '+(staysSplit?'checked':'')+'> Dividir em 2 apts ('+half+'+'+rest+')</label>':'')+
    '<select id="staysSortSelect" aria-label="Ordenar alojamentos" style="width:auto;min-height:34px;padding:6px 28px 6px 10px;font-size:12.5px"><option value="rec" '+(staysSort==='rec'?'selected':'')+'>Ordenar: Recomendados</option><option value="price" '+(staysSort==='price'?'selected':'')+'>Ordenar: Menor preço</option></select>'+
    '<button type="button" class="btn secondary" id="refreshStays" style="min-height:34px;padding:6px 11px;font-size:12.5px">↻ Atualizar</button>'+
   '</div>'+
  '</div>'+
  '<div id="staysResultsInner"></div>'+
 '</section>';

 root.innerHTML=tabsHTML+overviewHTML+shortlistHTML+resultsShell;

 // Bind events on rendered stays view
 root.querySelectorAll('[data-stay-stop]').forEach(b=>b.onclick=()=>{
  staysStopId=b.dataset.stayStop;staysLastData=null;renderStays();
 });
 root.querySelectorAll('[data-set-stay-mode]').forEach(b=>b.onclick=()=>{
  const k=b.dataset.setStayMode;
  change(()=>{
   const t=state.stops.find(x=>x.id===stop.id);
   if(t){t.stayType=k;t.stayPrice=null;t.stayName='';t.stayUrl='';t.stayQuote=null;}
  },'Alojamento alterado para '+STAY_LABELS[k]+'.');
 });
 if($('clearCustomStay'))$('clearCustomStay').onclick=()=>change(()=>{
  const t=state.stops.find(x=>x.id===stop.id);
  if(t){t.stayPrice=null;t.stayName='';t.stayUrl='';t.stayQuote=null;}
 },'Estimativa padrão reposta.');
 if($('addManualStayInline'))$('addManualStayInline').onclick=()=>manualStayDialog(stop);

 $('staysKindSeg').onclick=e=>{
  const b=e.target.closest('[data-stay-kind]');if(!b)return;
  staysFilter=b.dataset.stayKind;staysLastData=null;renderStays();
 };
 if($('staysSplitToggle'))$('staysSplitToggle').onchange=e=>{
  staysSplit=e.target.checked;staysLastData=null;renderStays();
 };
 $('staysSortSelect').onchange=e=>{staysSort=e.target.value;paintStaysResultsOnly();};
 $('refreshStays').onclick=()=>fetchStaysForCurrentStop(true);

 root.querySelectorAll('[data-vote-short]').forEach(b=>b.onclick=()=>voteShortlist(b.dataset.voteShort));
 root.querySelectorAll('[data-del-short]').forEach(b=>b.onclick=()=>deleteShortlist(b.dataset.delShort));
 root.querySelectorAll('[data-apply-short]').forEach(b=>b.onclick=()=>{
  const item=shortlist.find(x=>x.id===b.dataset.applyShort);if(!item)return;
  applyStayToStop(stop.id,item);
 });

 const matchesCurrent=matchesStaySearch(stop,staysLastData);
 if(!matchesCurrent&&!staysLoading)fetchStaysForCurrentStop(false);
 else paintStaysResultsOnly();
}

function matchesStaySearch(stop,data){
 return data&&data.city===stop.city&&data.checkin===stop.arrive&&data.checkout===stop.leave&&data.people===state.people&&data.kind===staysFilter&&Boolean(data.split)===staysSplit;
}

function paintStaysResultsOnly(){
 const box=$('staysResultsInner');if(!box)return;
 const stop=activeStayStop();if(!stop)return;
 if(staysLoading){
  box.innerHTML='<div class="empty">A pesquisar hostels, apartamentos e hotéis em <strong>'+esc(stop.c.name)+'</strong> para '+esc(dateFmt(stop.arrive)+' – '+dateFmt(stop.leave))+'…</div>';
  return;
 }
 const data=staysLastData;
 if(!matchesStaySearch(stop,data)||!Array.isArray(data.items)||!data.items.length){
  box.innerHTML='<div class="empty">Sem resultados encontrados. Usa os botões Airbnb, Booking ou Hostelworld acima.</div>';
  return;
 }
 const items=[...data.items];
 if(staysSort==='price')items.sort((a,b)=>a.pricePerPersonNight-b.pricePerPersonNight);

 box.innerHTML=
  '<div class="stays-note"><span>'+esc(data.note||'')+'</span><span class="count-pill">'+(data.livePricing?'Preços observados · confirmar grupo':'Estimativas')+' · '+items.length+' opções</span></div>'+
  '<div class="stays-grid">'+items.map((item,idx)=>{
   const inShort=shortlist.some(s=>s.city===stop.city&&s.title.toLowerCase()===item.title.toLowerCase());
   const isPicked=stop.stayPrice===item.pricePerPersonNight&&stop.stayName===item.title;
   return '<article class="stay-card">'+
    '<div class="stay-media '+esc(item.kind)+'">'+
     (item.image?'<img src="'+esc(item.image)+'" alt="" loading="lazy" referrerpolicy="no-referrer">':'')+
     '<div class="stay-media-badges">'+
      '<span class="stay-type-pill">'+esc(item.badge||STAY_LABELS[item.kind]||'Alojamento')+'</span>'+
      (item.rating?'<span class="stay-rating-pill">★ '+esc(item.rating)+(item.reviews?' ('+item.reviews+')':'')+'</span>':'<span class="stay-type-pill">'+(item.livePrice?'Preço observado':'Agosto est.')+'</span>')+
     '</div>'+
    '</div>'+
    '<div class="stay-body">'+
     '<h3>'+esc(item.title)+'</h3>'+
     '<div class="stay-hood">'+esc(item.neighborhood||stop.c.name)+'</div>'+
     (item.amenities?.length?'<div class="stay-tags">'+item.amenities.map(a=>'<span>'+esc(a)+'</span>').join('')+'</div>':'')+
     '<div class="stay-price-box">'+
      '<div class="stay-price-main"><b>'+money(item.pricePerPersonNight)+'</b><small>/noite · pessoa</small></div>'+
      '<div class="stay-price-sub">'+money(item.pricePerPersonNight*stop.nights)+'/pessoa<br>'+money(item.pricePerPersonNight*stop.nights*state.people)+' grupo</div>'+
     '</div>'+
     '<small>'+esc(item.unitsLabel||'')+'</small>'+(item.priceBasis?'<small>'+esc(item.priceBasis)+'</small>':'')+
     '<div class="stay-actions">'+
      '<button type="button" class="btn '+(isPicked?'secondary':'primary')+'" data-use-result="'+idx+'">'+(isPicked?'✓ Aplicado':'Usar preço')+'</button>'+
      '<button type="button" class="btn secondary" data-pin-result="'+idx+'">'+(inShort?'♥ Guardado':'Guardar')+'</button>'+
      (item.url?'<a class="btn secondary" href="'+esc(item.url)+'" target="_blank" rel="noopener">Ver ↗</a>':'')+
     '</div>'+
    '</div>'+
   '</article>';
  }).join('')+'</div>';

 box.querySelectorAll('[data-use-result]').forEach(b=>b.onclick=()=>{
  const item=items[Number(b.dataset.useResult)];if(!item)return;
  applyStayToStop(stop.id,{...item,city:data.city,checkin:data.checkin,checkout:data.checkout,people:data.people});
 });
 box.querySelectorAll('[data-pin-result]').forEach(b=>b.onclick=()=>{
  const item=items[Number(b.dataset.pinResult)];if(!item)return;
  saveToShortlist({
   city:stop.city,
   title:item.title,
   kind:item.kind,
   pricePerPersonNight:item.pricePerPersonNight,
   totalGroupPrice:item.pricePerPersonNight*stop.nights*state.people,
   unitsLabel:item.unitsLabel||'',
   nights:stop.nights,
   people:data.people,
   checkin:data.checkin,
   checkout:stop.leave,
   rating:item.rating||null,
   url:item.url||'',
   image:item.image||'',
   notes:item.neighborhood||''
  });
 });
}

function applyStayToStop(stopId,item){
 const current=model.stops.find(x=>x.id===stopId);
 if(!current||item.city!==current.city||item.checkin!==current.arrive||item.checkout!==current.leave||item.people!==state.people){
  toast('Preço desatualizado ou sem datas confirmadas. Pesquisa novamente ou introduz um preço manual atualizado.');
  return;
 }
 change(()=>{
  const t=state.stops.find(x=>x.id===stopId);
  if(!t)return;
  t.stayType=['hostel','airbnb','hotel'].includes(item.kind)?item.kind:'hostel';
  t.stayPrice=Number(item.pricePerPersonNight);
  t.stayName=String(item.title||'').slice(0,85);
  t.stayUrl=String(item.url||'').slice(0,450);
  t.stayQuote={checkin:item.checkin,checkout:item.checkout,people:item.people};
 },'Alojamento aplicado ao orçamento.');
}

async function saveToShortlist(entry){
 const item={
  id:uid(),
  city:entry.city,
  title:entry.title,
  kind:entry.kind||'airbnb',
  pricePerPersonNight:Math.round(Number(entry.pricePerPersonNight||40)*100)/100,
  totalGroupPrice:Math.round(Number(entry.totalGroupPrice||0)),
  unitsLabel:entry.unitsLabel||'',
  nights:entry.nights||2,
  people:entry.people||null,
  checkin:entry.checkin||'',
  checkout:entry.checkout||'',
  rating:entry.rating||null,
  url:entry.url||'',
  image:entry.image||'',
  notes:entry.notes||'',
  addedBy:nickname,
  votes:[nickname]
 };
 if(serverInfo.connected){
  try{
   const res=await fetch('/api/shortlist',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({item,author:nickname,clientId})
   });
   if(res.status===401){lockForAuth();return;}
   if(res.ok){
    const data=await res.json();
    if(data.revision>=serverInfo.revision){serverInfo.revision=data.revision;shortlist=data.shortlist;}
    pullGroupState();
    persist();render(false);toast('Guardado nos favoritos do grupo.');
    return;
   }
  }catch{}
  toast('Não foi possível guardar no grupo. Tenta novamente.');return;
 }
 const idx=shortlist.findIndex(x=>x.city===item.city&&x.title.toLowerCase()===item.title.toLowerCase());
 if(idx>=0)shortlist[idx]={...shortlist[idx],...item,id:shortlist[idx].id};
 else shortlist.unshift(item);
 persist();render(false);toast('Guardado nos favoritos.');
}

async function voteShortlist(id){
 if(serverInfo.connected){
  try{
   const res=await fetch('/api/shortlist/vote',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({id,author:nickname,clientId})
   });
   if(res.status===401){lockForAuth();return;}
   if(res.ok){
    const data=await res.json();
    if(data.revision>=serverInfo.revision){serverInfo.revision=data.revision;shortlist=data.shortlist;}
    pullGroupState();
    persist();render(false);return;
   }
  }catch{}
  toast('Não foi possível guardar no grupo. Tenta novamente.');return;
 }
 const t=shortlist.find(x=>x.id===id);if(!t)return;
 t.votes=Array.isArray(t.votes)?t.votes:[];
 if(t.votes.includes(nickname))t.votes=t.votes.filter(v=>v!==nickname);
 else t.votes.push(nickname);
 persist();render(false);
}

async function deleteShortlist(id){
 if(serverInfo.connected){
  try{
   const res=await fetch('/api/shortlist/'+encodeURIComponent(id),{method:'DELETE'});
   if(res.status===401){lockForAuth();return;}
   if(res.ok){
    const data=await res.json();
    if(data.revision>=serverInfo.revision){serverInfo.revision=data.revision;shortlist=data.shortlist;}
    pullGroupState();
    persist();render(false);toast('Favorito removido.');return;
   }
  }catch{}
  toast('Não foi possível guardar no grupo. Tenta novamente.');return;
 }
 shortlist=shortlist.filter(x=>x.id!==id);
 persist();render(false);toast('Favorito removido.');
}

function manualStayDialog(defaultStop=null){
 const stop=defaultStop||activeStayStop();
 if(!stop){toast('Adiciona primeiro um destino ao roteiro.');return;}
 openModal('Guardar link Airbnb / Booking / Hostel',stop.c.flag+' '+stop.c.name+' · '+dateFmt(stop.arrive)+' – '+dateFmt(stop.leave)+' ('+stop.nights+' noites · '+state.people+' pessoas)',
  '<form id="manualStayForm" class="modal-pad modal-form">'+
   '<label class="field">Paragem do roteiro<select name="stopId" id="msStop">'+model.stops.map((s,i)=>'<option value="'+esc(s.id)+'" '+(s.id===stop.id?'selected':'')+'>'+(i+1)+'. '+esc(s.c.flag+' '+s.c.name)+' ('+dateFmt(s.arrive)+' – '+dateFmt(s.leave)+')</option>').join('')+'</select></label>'+
   '<div class="field-grid">'+
    '<label class="field">Nome do alojamento<input type="text" name="title" maxlength="90" required placeholder="Ex.: Airbnb Bairro Judeu / Onefam"></label>'+
    '<label class="field">Tipo<select name="kind"><option value="airbnb">Airbnb / Apartamento</option><option value="hostel">Hostel</option><option value="hotel">Hotel</option></select></label>'+
   '</div>'+
   '<label class="field">Link (Airbnb, Booking, Hostelworld…)<input type="url" name="url" placeholder="https://www.airbnb.pt/rooms/..."></label>'+
   '<div class="field-grid">'+
    '<label class="field">Preço total do grupo (€, estadia toda)<input type="number" name="totalGroup" id="msTotalGroup" min="0" max="500000" step="1" placeholder="Ex.: '+Math.round(stop.stayRate*stop.nights*state.people)+'"><small>Calcula automaticamente €/noite por pessoa.</small></label>'+
    '<label class="field">Ou preço por pessoa / noite (€)<input type="number" name="perPersonNight" id="msPerNight" min="1" max="5000" step="0.5" required value="'+esc(stop.stayRate)+'"></label>'+
   '</div>'+
   '<label class="field">Notas (opcional)<input type="text" name="notes" maxlength="160" placeholder="Ex.: 2 apartamentos no mesmo prédio, cancelamento grátis"></label>'+
   '<label class="check"><input type="checkbox" name="applyNow" checked> Aplicar já este preço ao orçamento desta paragem</label>'+
   '<div class="modal-actions"><button type="submit" class="btn primary">Guardar alojamento</button></div>'+
  '</form>');
 const recalc=()=>{
  const s=model.stops.find(x=>x.id===$('msStop').value)||stop;
  const tg=Number($('msTotalGroup').value);
  if(tg>0)$('msPerNight').value=String(Math.round((tg/(s.nights*state.people))*100)/100);
 };
 $('msTotalGroup').addEventListener('input',recalc);
 $('msStop').addEventListener('change',recalc);
 $('manualStayForm').onsubmit=async e=>{
  e.preventDefault();
  const f=new FormData(e.target);
  const s=model.stops.find(x=>x.id===f.get('stopId'))||stop;
  const rate=Number(f.get('perPersonNight'));
  const entry={
   city:s.city,
   title:f.get('title'),
   kind:f.get('kind'),
   pricePerPersonNight:rate,
   totalGroupPrice:Math.round(rate*s.nights*state.people),
   nights:s.nights,
   people:state.people,
   checkin:s.arrive,
   checkout:s.leave,
   url:f.get('url'),
   notes:f.get('notes')
  };
  closeModal();
  await saveToShortlist(entry);
  if(f.has('applyNow'))applyStayToStop(s.id,entry);
 };
}

/* ── Budget, Pass, Alerts & Dialogs ───────────────────────────────────────── */
function renderBudget(){
 const factor=scope==='group'?state.people:1,total=model.total*factor,withMargin=model.withMargin*factor,target=state.budget*factor,remaining=target-withMargin;
 const perDay=model.days?withMargin/model.days:0;
 document.querySelectorAll('[data-scope]').forEach(x=>x.classList.toggle('active',x.dataset.scope===scope));
 const costs=cats.map(([k,label,color])=>[label,model.categories[k]*factor,color]);
 const maxCat=Math.max(1,...costs.map(r=>r[1]));
 $('budgetBody').innerHTML=
  '<div class="budget-inner">'+
   '<div class="budget-hero">'+
    '<small>Total estimado '+(scope==='group'?'para '+state.people+' pessoas':'por pessoa')+'</small>'+
    '<div class="budget-big-row"><div class="budget-big">'+money(withMargin)+'</div>'+(model.days?'<span class="per-day-pill">~'+money(perDay)+'/dia</span>':'')+'</div>'+
    '<small class="tabular">'+money(total)+' antes da margem</small>'+
   '</div>'+
   '<div class="stackbar" aria-label="Divisão do orçamento">'+costs.filter(r=>r[1]>0).map(([label,v,color])=>'<span title="'+esc(label+': '+money(v))+'" style="width:'+(v/Math.max(1,total)*100)+'%;background:'+color+'"></span>').join('')+'</div>'+
   '<div class="budget-cats">'+
    costs.map(([label,v,color])=>'<div class="budget-cat-row"><div class="budget-line"><span class="cat"><i class="dot" style="background:'+color+'"></i>'+esc(label)+'</span><strong>'+money(v)+'</strong></div><div class="cat-mini-bar"><span style="width:'+(v/maxCat*100)+'%;background:'+color+'"></span></div></div>').join('')+
   '</div>'+
   '<div class="rule"></div>'+
   '<div class="budget-line"><span>Margem para imprevistos ('+state.margin+'%)</span><strong>'+money(withMargin-total)+'</strong></div>'+
   '<div class="budget-line"><strong>Total</strong><strong>'+money(withMargin)+'</strong></div>'+
   '<div class="budget-margin"><label for="marginInput">Alterar margem (%)</label><input id="marginInput" type="number" min="0" max="50" value="'+state.margin+'"></div>'+
   (target>0?'<div class="rule"></div><div class="budget-line"><span>Meta '+money(target)+'</span><strong class="'+(remaining>=0?'under':'over')+'">'+money(Math.abs(remaining))+(remaining>=0?' livres':' acima')+'</strong></div><div class="range-track '+(remaining<0?'over':'')+'"><span style="width:'+Math.min(100,withMargin/target*100)+'%"></span></div><small class="tabular">'+Math.round(withMargin/target*100)+'% do orçamento</small>':'')+
   '<div class="budget-range"><small>Intervalo de planeamento (com margem)</small><b>'+money(model.low*factor)+' – '+money(model.high*factor)+'</b><small>Variação estimada na época alta. Não são limites garantidos.</small></div>'+
   '<button class="btn secondary block" type="button" style="margin-top:14px" id="exportCsv">Exportar orçamento CSV</button>'+
  '</div>';
 $('marginInput').onchange=e=>change(()=>state.margin=e.target.value);
 $('exportCsv').onclick=exportCSV;
}

function renderPass(){
 const p=model.pass;
 $('passPanel').innerHTML='<h2>Interrail ou bilhetes avulsos?</h2>'+(p?
  '<div class="pass-row"><span>'+p.days+' dia(s) estimados de comboio</span><b>'+money(p.standalone)+'</b></div>'+
  '<div class="pass-row"><span>Passe jovem '+p.validDays+' dias</span><b>'+money(p.pass)+'</b></div>'+
  '<div class="pass-row"><span>Reservas de lugares estimadas</span><b>'+money(p.res)+'</b></div>'+
  '<div class="pass-row"><span>Passe + reservas</span><b>'+money(p.total)+'</b></div>'+
  '<div class="pass-message">'+(p.difference<=0?'O passe pode poupar '+money(-p.difference):'Bilhetes avulsos podem poupar '+money(p.difference))+' por pessoa.</div>'+
  '<p class="small" style="margin-top:10px">Tarifas de 2026, só para os comboios selecionados. Confirmar elegibilidade, reservas, dias de viagem e disponibilidade. '+source('pass','Preços de referência')+'.</p>':
  '<p class="muted">Adiciona ligações de comboio para comparar. A comparação flexível cobre até 15 dias de viagem ferroviária num roteiro até 60 dias.</p>');
}

function renderAlerts(){
 const items=[],warn=t=>items.push(['warn',t]),info=t=>items.push(['info',t]);
 if(model.days&&(model.days<14||model.days>18))info('A duração ('+model.days+' dias) está fora da meta inicial de 14–18 dias.');
 if(model.stops.length&&(!model.stops.some(s=>s.city==='london')||!model.stops.some(s=>s.city==='paris')))info('Londres e Paris eram os destinos principais do grupo.');
 if(model.stops.some(t=>t.stayStale))warn('Há alojamentos com preços desatualizados. O orçamento usa as estimativas até voltares a confirmar as datas e o grupo.');
 if(model.routeWarnings)warn(model.routeWarnings+' ligação(ões) sem referência específica ou com condição especial. Confirmar existência, duração, escalas e horários.');
 if(model.legs.some(l=>l.mode==='flight'&&l.kind==='model'))warn('Alguns voos podem exigir escala. A estimativa não garante voo direto.');
 if(model.legs.some(l=>l.hours>17))warn('Uma ligação ultrapassa 17h de viagem. Ajusta as noites em trânsito se necessário.');
 if(model.stops.some(t=>t.city==='budapest'&&t.arrive<'2027-08-15'&&t.leave>'2027-08-10'))warn('Budapeste coincide com o '+source('sziget','Sziget (10–14 agosto)')+'. Os alojamentos sobem muito.');
 if(model.stops.some(t=>t.city==='edinburgh'&&t.arrive.slice(5,7)==='08'))warn('Edimburgo tem forte procura de alojamentos em agosto (Fringe Festival).');
 if(model.visitingUK)info('Levar passaporte e confirmar '+source('eta','ETA britânica')+' se aplicável.');
 if(state.people>=10&&model.stops.length)info('Pedir cotação para quartos completos (10 ou 6+4 lugares) ou comparar 2× Airbnbs no separador Alojamentos.');
 if(!items.length)items.push(['ok','Sem alertas neste roteiro. Confirmar preços e horários antes de reservar.']);
 $('alertsPanel').innerHTML='<h2>A verificar</h2><ul>'+items.map(([type,text])=>'<li class="'+type+'">'+SVG[type]+'<span>'+text+'</span></li>').join('')+'</ul>';
}

function openModal(title,sub,content){
 $('modalTitle').textContent=title;$('modalSub').textContent=sub;$('modalBody').innerHTML=content;
 $('modalClose').classList.toggle('hidden',Boolean(serverInfo.locked));
 if(!$('modal').open)$('modal').showModal();
 $('modal').scrollTop=0;
}
const closeModal=()=>{if(!serverInfo.locked)$('modal').close();};
$('modalClose').onclick=closeModal;
$('modal').addEventListener('cancel',e=>{if(serverInfo.locked)e.preventDefault();});
$('modal').addEventListener('click',e=>{if(serverInfo.locked)return;if(e.target===$('modal')){const r=$('modal').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal()}});

function showAdd(){
 openModal('Adicionar destino','Escolhe uma cidade do catálogo. Será acrescentada ao fim do roteiro.','<div class="modal-search"><input type="search" id="citySearch" placeholder="Pesquisar cidade ou país..." aria-label="Pesquisar destino" autocomplete="off"></div><div id="cityOptions" class="city-options"></div><div class="modal-pad" style="padding-top:0"><button type="button" class="btn secondary block" id="customFromAdd">+ Cidade fora do catálogo</button></div>');
 function results(){
  const norm=t=>t.toLocaleLowerCase('pt').normalize('NFD').replace(/\p{Diacritic}/gu,'');
  const q=norm($('citySearch').value);
  const popular=['london','paris','amsterdam','berlin','prague','vienna','budapest','rome','krakow','barcelona','brussels','munich'];
  let city=Object.values(citiesFor(state)).filter(c=>norm(c.name+' '+c.country+' '+c.id).includes(q));
  if(!q)city.sort((a,b)=>(popular.includes(a.id)?popular.indexOf(a.id):999)-(popular.includes(b.id)?popular.indexOf(b.id):999)||a.name.localeCompare(b.name,'pt'));
  else city.sort((a,b)=>a.name.localeCompare(b.name,'pt'));
  const inRoute=new Set(state.stops.map(s=>s.city));
  $('cityOptions').innerHTML=city.length?city.map(c=>'<button type="button" class="city-option" data-add="'+esc(c.id)+'"><span><strong>'+esc(c.flag+' '+c.name)+(inRoute.has(c.id)?'<span class="in-route-pill">No roteiro</span>':'')+'</strong><small>'+esc(c.country)+'</small></span><span class="price">'+money(state.rates[c.id]?.hostel??c.hostel)+'/noite</span><span class="plus">+</span></button>').join(''):'<div class="empty">Nenhuma cidade encontrada. Podes criar uma cidade própria.</div>';
  $('cityOptions').querySelectorAll('[data-add]').forEach(b=>b.onclick=()=>addCity(b.dataset.add));
 }
 $('citySearch').addEventListener('input',results);$('customFromAdd').onclick=()=>customDialog(true);results();$('citySearch').focus();
}

function addCity(id){
 closeModal();showPage('planner');
 change(()=>state.stops.push({id:uid(),city:id,nights:2,outings:null,stayType:'hostel',stayPrice:null,stayName:'',stayUrl:''}),'Destino adicionado.');
 const last=state.stops.at(-1);
 requestAnimationFrame(()=>$('stop-'+last.id)?.scrollIntoView({block:'center',behavior:'smooth'}));
}

function priceFields(c){
 return fields.map(([k,label,units])=>'<label class="field">'+esc(label)+'<div class="input-with-unit"><input name="'+k+'" type="number" min="0" max="3000" step="0.5" required value="'+esc(c[k])+'"><span>'+units+'</span></div></label>').join('');
}

function editCity(id,stopId=null){
 const city=citiesFor(state)[id];if(!city)return;const c={...city,...state.rates[id]},v=stopId?model.stops.find(x=>x.id===stopId):null;
 const rawStop=stopId?state.stops.find(x=>x.id===stopId):null;
 openModal('Custos · '+city.flag+' '+city.name,v?dateFmt(v.arrive)+' – '+dateFmt(v.leave)+' · '+v.nights+' noites':'Valores-padrão desta cidade no teu plano.',
  '<form id="costForm" class="modal-pad modal-form">'+
  (v?'<div class="field-grid"><label class="field">Modalidade de alojamento<select name="stayType"><option value="hostel" '+(v.stayType==='hostel'?'selected':'')+'>Hostel (dormitório / grupo)</option><option value="airbnb" '+(v.stayType==='airbnb'?'selected':'')+'>Airbnb / Apartamento</option><option value="hotel" '+(v.stayType==='hotel'?'selected':'')+'>Hotel 3★ (quartos duplos)</option></select></label><label class="field">Preço fixo alojamento (opcional, €/noite)<input name="stayPrice" type="number" min="0" max="5000" step="0.5" placeholder="Automático ('+v.stayOptions[v.stayType]+' €)" value="'+esc(v.stayPrice??'')+'"></label></div>':'')+
  '<div class="field-grid">'+priceFields(c)+'</div>'+
  (v?'<label class="field">Número de saídas à noite<input name="outings" type="number" min="0" max="60" step="1" placeholder="Automático ('+v.outings+')" value="'+esc(rawStop?.outings??'')+'"><small>Deixa vazio para estimar pelo número de noites.</small></label>':'')+
  '<div class="modal-note">Estes preços por pessoa aplicam-se a esta cidade. Para comparar Airbnbs, Hostels e Hotéis nas datas exatas, abre o separador <b>Alojamentos</b>. '+(city.source?source(city.source,'Referência de alojamento')+' · '+source('daily','Guias de custos'):'Cidade adicionada manualmente.')+'</div>'+
  (v&&city.attractions.length?'<div><h3>Sugestões de visita</h3><ul style="padding-left:20px;margin:6px 0;color:var(--text-soft);font-size:13.5px">'+city.attractions.map(a=>'<li>'+esc(a)+'</li>').join('')+'</ul>'+(city.id==='paris'?'<p class="small">'+source('louvreg','Confirmar reserva para grupos no Louvre')+'</p>':'')+'</div>':'')+
  '<div class="modal-actions">'+(v?'<button type="button" class="btn secondary" id="openStaysFromEdit">Pesquisar alojamentos</button>':'')+'<button type="button" class="btn quiet" id="resetCity">Repor estimativas</button><button class="btn primary" type="submit">Aplicar preços</button></div></form>');
 if($('openStaysFromEdit'))$('openStaysFromEdit').onclick=()=>{closeModal();showPage('stays',stopId);};
 $('costForm').onsubmit=e=>{
  e.preventDefault();const f=new FormData(e.target);
  change(()=>{
   state.rates[id]=Object.fromEntries(fields.map(([k])=>[k,Number(f.get(k))]));
   if(v){
    const target=state.stops.find(x=>x.id===stopId);
    target.outings=f.get('outings')===''?null:Number(f.get('outings'));
    const newType=f.get('stayType')||'hostel';
    const newPrice=f.get('stayPrice')===''?null:Number(f.get('stayPrice'));
    if(newType!==target.stayType||newPrice!==target.stayPrice){
     target.stayName='';target.stayUrl='';target.stayQuote=null;
    }
    target.stayType=newType;
    target.stayPrice=f.get('stayPrice')===''?null:Number(f.get('stayPrice'));
    if(target.stayPrice==null){target.stayName='';target.stayUrl='';target.stayQuote=null;}
   }
  },'Preços atualizados.');
  closeModal();
 };
 $('resetCity').onclick=()=>{change(()=>{delete state.rates[id];if(v){const target=state.stops.find(x=>x.id===stopId);target.outings=null;target.stayType='hostel';target.stayPrice=null;target.stayName='';target.stayUrl='';target.stayQuote=null;}},'Estimativas repostas.');closeModal()};
}

function customDialog(addAfter=false){
 openModal('Criar cidade própria','Os preços serão utilizados nesta viagem e ficam guardados.',
  '<form id="customForm" class="modal-pad modal-form"><div class="field-grid"><label class="field">Cidade<input name="name" type="text" maxlength="55" placeholder="Ex.: Dresden" required></label><label class="field">País<input name="country" type="text" maxlength="55" placeholder="Ex.: Alemanha" required></label></div><div class="field-grid">'+priceFields({hostel:40,food:27,local:6,activity:8,night:28})+'</div><label class="field">Conectividade terrestre<select name="zone"><option value="continental">Continente europeu</option><option value="uk">Grã-Bretanha</option><option value="island">Ilha / acesso sobretudo por avião</option><option value="busonly">Principalmente autocarro (comboio limitado)</option></select></label><div class="field-grid"><label class="field">Latitude (opcional)<input type="number" step="any" name="lat" min="-85" max="85" placeholder="Ex.: 51.05"></label><label class="field">Longitude (opcional)<input type="number" step="any" name="lon" min="-180" max="180" placeholder="Ex.: 13.74"></label></div><div class="modal-note">Com as duas coordenadas, a cidade aparece no mapa e recebe pesquisa de alojamentos e estimativas por distância.</div><div class="modal-actions"><button class="btn primary">Criar'+(addAfter?' e adicionar':'')+'</button></div></form>');
 $('customForm').onsubmit=e=>{
  e.preventDefault();const f=new FormData(e.target),id='custom-'+uid(),lat=f.get('lat'),lon=f.get('lon');
  if((lat===''&&lon!=='')||(lon===''&&lat!=='')){toast('Introduz as duas coordenadas ou deixa ambas vazias.');return}
  change(()=>{state.custom[id]={id,name:f.get('name'),country:f.get('country'),zone:f.get('zone'),lat:lat===''?null:Number(lat),lon:lon===''?null:Number(lon),...Object.fromEntries(fields.map(([k])=>[k,Number(f.get(k))]))};if(addAfter)state.stops.push({id:uid(),city:id,nights:2,outings:null,stayType:'hostel',stayPrice:null,stayName:'',stayUrl:''})},'Cidade criada.');closeModal();
 };
}

function legDialog(k){
 const l=model.legs.find(x=>x.key===k);if(!l)return;
 let mode=l.requested;if(mode!=='auto'&&!l.opts.some(o=>o.mode===mode))mode='auto';
 const auto=()=>{const t=structuredClone(state);delete t.legs[k];return compute(t).legs.find(x=>x.key===k)};
 const autoOpt=auto();
 const flightExtra=state.bag+state.airport;
 const cardHTML=(val,iconHtml,title,meta,price,extraNote)=>
  '<button type="button" class="choice '+(mode===val?'selected':'')+'" data-mode-choice="'+val+'">'+
   '<span class="choice-main">'+iconHtml+'<span><strong>'+esc(title)+'</strong><small>'+esc(meta)+'</small></span></span>'+
   '<span class="choice-price"><b>'+money(price)+'</b>'+(extraNote?'<small>'+esc(extraNote)+'</small>':'')+'</span>'+
  '</button>';

 const modeCards=
  cardHTML('auto','<span class="leg-icon manual" aria-hidden="true">'+SVG.auto+'</span>','Automático (recomendado)','Escolhe: '+MODE_LABELS[autoOpt.mode]+' · '+hours(autoOpt.hours),autoOpt.total,autoOpt.mode==='flight'?'inclui extras':'')+
  l.opts.map(o=>{
   const isFlight=o.mode==='flight',total=o.price+(isFlight?flightExtra:0);
   const meta=[hours(o.hours),o.nights?o.nights+'n trânsito':null,o.kind==='reference'?'Ref.':o.kind==='model'?'Estimado':o.kind==='same'?'Mesmo local':'Personalizado'].filter(Boolean).join(' · ');
   return cardHTML(o.mode,transportIcon(o.mode),MODE_LABELS[o.mode],meta,total,isFlight?'+'+money(flightExtra)+' extras':'');
  }).join('');

 openModal(l.a.flag+' '+l.a.name+' → '+l.b.flag+' '+l.b.name,'Compara opções e ajusta valores se já tiveres cotação.',
  '<form id="legForm" class="modal-pad modal-form">'+
   '<input type="hidden" id="legMode" name="mode" value="'+esc(mode)+'">'+
   '<span class="mode-cards-label">Meio de transporte</span>'+
   '<div class="choice-list" id="modeCards">'+modeCards+'</div>'+
   '<div class="modal-note" id="legEstimate"></div>'+
   '<div class="field-grid">'+
    '<label class="field">Bilhete por pessoa (€)<input type="number" name="price" id="legPrice" min="0" max="20000" step="0.01" value="'+esc(l.edit.price??'')+'"></label>'+
    '<label class="field">Duração da ligação (horas)<input type="number" name="hours" id="legHours" min="0" max="240" step="0.1" value="'+esc(l.edit.hours??'')+'"></label>'+
    '<label class="field">Noites em trânsito<input type="number" name="nights" id="legNights" min="0" max="7" step="1" value="'+esc(l.edit.nights??'')+'"></label>'+
    '<label class="field" id="reservationField">Reserva com Interrail (€)<input type="number" name="reservation" id="legRes" min="0" max="500" step="0.01" value="'+esc(l.edit.reservation??'')+'"></label>'+
   '</div>'+
   '<div class="modal-note">Deixa os campos vazios para usar as estimativas. Uma noite em trânsito aumenta a duração sem adicionar noite de alojamento. Voo inclui bagagem e acessos definidos em Preferências.</div>'+
   '<div class="modal-actions"><button class="btn quiet" type="button" id="resetLeg">Repor automático</button><button class="btn primary" type="submit">Aplicar ligação</button></div>'+
  '</form>');

 function display(){
  const m=$('legMode').value,o=m==='auto'?autoOpt:l.opts.find(x=>x.mode===m);
  if(!o)return;
  $('modeCards').querySelectorAll('[data-mode-choice]').forEach(b=>b.classList.toggle('selected',b.dataset.modeChoice===m));
  $('legPrice').placeholder=String(o.price);$('legHours').placeholder=String(o.hours);$('legNights').placeholder=String(o.nights);$('legRes').placeholder=String(o.reservation||0);
  $('reservationField').classList.toggle('hidden',!['rail','nightrail'].includes(o.mode));
  $('legEstimate').innerHTML='<strong>'+esc(MODE_LABELS[o.mode])+' · '+money(o.price)+(o.mode==='flight'?' + '+money(flightExtra)+' de extras':'')+' · '+hours(o.hours)+'</strong><br>'+(o.kind==='reference'?'Estimativa do corredor baseada em referência.':o.kind==='model'?'Estimativa calculada com distância e modo. Confirmar se a ligação existe e se requer transbordo.':o.kind==='same'?'Origem e destino coincidem.':'Introduz o teu próprio preço e duração.')+(o.source?'<br>'+source(o.source,'Consultar referência / operador'):'');
 }
 $('modeCards').onclick=e=>{
  const b=e.target.closest('[data-mode-choice]');if(!b)return;
  $('legMode').value=b.dataset.modeChoice;
  for(const id of ['legPrice','legHours','legNights','legRes'])$(id).value='';
  display();
 };
 display();
 $('legForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);change(()=>{let o={mode:f.get('mode')};for(const field of ['price','hours','nights','reservation'])if(f.get(field)!=='')o[field]=Number(f.get(field));state.legs[l.key]=o},'Ligação atualizada.');closeModal()};
 $('resetLeg').onclick=()=>{change(()=>delete state.legs[k],'Ligação automática reposta.');closeModal()};
}

function settingsDialog(){
 openModal('Preferências de viagem','Aplica-se aos trajetos automáticos e ao cálculo do orçamento.',
  '<form class="modal-pad modal-form" id="prefs"><label class="field">Escolha automática de transporte<select name="preference"><option value="balanced">Equilibrar tempo e custo</option><option value="cheap">Privilegiar poupança</option><option value="fast">Privilegiar tempo de viagem</option></select></label><label class="check"><input name="roundTrip" type="checkbox" '+(state.roundTrip?'checked':'')+'> Incluir regresso à cidade de origem</label><label class="check"><input name="allowNight" type="checkbox" '+(state.allowNight?'checked':'')+'> Permitir autocarros e comboios noturnos em ligações automáticas</label><div class="field-grid">'+[['bag','Bagagem por voo'],['airport','Acessos por voo'],['insurance','Seguro por pessoa'],['eta','ETA britânica (se Reino Unido)'],['misc','Extras por pessoa'],['margin','Margem (%)']].map(([k,label])=>'<label class="field">'+esc(label)+'<input type="number" name="'+k+'" min="0" max="'+(k==='margin'?50:5000)+'" step="1" value="'+state[k]+'" required></label>').join('')+'</div><div class="modal-note">As ligações que escolheste manualmente mantêm o modo selecionado. Para usar a nova preferência, repõe o modo automático em cada ligação.</div><div class="modal-actions"><button type="button" class="btn quiet" id="autoAll">Repor todas em auto</button><button class="btn primary">Aplicar</button></div></form>');
 $('prefs').elements.preference.value=state.preference;
 function apply(auto){const f=new FormData($('prefs'));change(()=>{state.roundTrip=f.has('roundTrip');state.allowNight=f.has('allowNight');state.preference=f.get('preference');for(const k of ['bag','airport','insurance','eta','misc','margin'])state[k]=Number(f.get(k));if(auto)state.legs={}},auto?'Ligações recalculadas automaticamente.':'Preferências atualizadas.');closeModal()}
 $('prefs').onsubmit=e=>{e.preventDefault();apply(false)};$('autoAll').onclick=()=>apply(true);
}

function presetDialog(){
 const groupChoices=saved.length
  ?'<div class="preset-section-label">Propostas guardadas pelo grupo ('+saved.length+')</div>'+saved.slice(0,12).map(x=>{
   const s=normalize(x.state),m=compute(s);
   const route=m.stops.map(t=>t.c.name+' '+t.nights+'n').join(' · ')||'Sem destinos';
   return '<button type="button" class="choice" data-load-preset-saved="'+esc(x.id)+'"><span class="choice-main"><span><strong>'+esc(x.name)+' '+authorBadge(x.author||'Grupo')+'</strong><small>'+esc(route)+'</small></span></span><span class="choice-price"><b>'+money(m.withMargin)+'</b><small>'+m.days+' dias · ♥ '+(x.votes?.length||0)+'</small></span></button>';
  }).join('')
  :'';
 openModal('Percursos sugeridos','Escolhe um percurso base ou cria uma cópia privada de uma proposta do grupo.',
  '<div class="modal-pad choice-list">'+
   '<div class="preset-section-label" style="margin-top:0">Percursos base</div>'+
   PRESETS.map(p=>{
    const m=compute(preset(p.id,state));
    const route=p.stops.map(([c,n])=>CITIES[c].name+' '+n+'n').join(' · ');
    return '<button type="button" class="choice" data-preset="'+p.id+'"><span class="choice-main"><span><strong>'+esc(p.name)+(p.tag?' <span class="in-route-pill">'+esc(p.tag)+'</span>':'')+'</strong><small>'+esc(route)+'</small></span></span><span class="choice-price"><b>'+money(m.withMargin)+'</b><small>'+m.days+' dias · '+p.stops.length+' cid.</small></span></button>';
   }).join('')+
   groupChoices+
   '<button type="button" class="btn secondary block" id="blankPlan" style="margin-top:4px">Começar sem destinos</button>'+
  '</div>');
 $('modalBody').querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{const p=b.dataset.preset;change(()=>state=preset(p,state),'Percurso carregado.');closeModal()});
 $('modalBody').querySelectorAll('[data-load-preset-saved]').forEach(b=>b.onclick=()=>{
  const found=saved.find(x=>x.id===b.dataset.loadPresetSaved);if(!found)return;
  change(()=>state=normalize(found.state),'Cópia da proposta de '+(found.author||'Grupo')+' carregada no teu itinerário.');closeModal();
 });
 $('blankPlan').onclick=()=>{change(()=>{state.stops=[];state.legs={};state.name='Nova viagem'},'Novo plano.');closeModal()};
}

function renderCatalog(){
 const norm=t=>t.toLocaleLowerCase('pt').normalize('NFD').replace(/\p{Diacritic}/gu,''),q=norm($('catalogSearch').value||'');
 const city=Object.values(model.cities).filter(c=>norm(c.name+' '+c.country+' '+c.id).includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'pt'));
 const inRoute=new Set(state.stops.map(s=>s.city));
 $('catalogCount').textContent=city.length+' de '+Object.keys(model.cities).length+' cidades';
 $('catalogList').innerHTML='<table class="catalog-table"><thead><tr><th>Destino</th><th>Hostel/noite</th><th>Airbnb/noite*</th><th>Comida/dia</th><th>Local/dia</th><th>Visitas/dia</th><th>Noite/saída</th><th>Base diária*</th><th>Ações</th></tr></thead><tbody>'+
  city.map(c=>{const v={...c,...state.rates[c.id]},est=stayEstimatesFor(v);return '<tr><td><strong>'+esc(c.flag+' '+c.name)+'</strong>'+(inRoute.has(c.id)?'<span class="in-route-pill">No roteiro</span>':'')+'<small>'+esc(c.country)+(state.rates[c.id]?' · editado':'')+'</small></td><td>'+money(v.hostel)+'</td><td>'+money(est.airbnb)+'</td><td>'+money(v.food)+'</td><td>'+money(v.local)+'</td><td>'+money(v.activity)+'</td><td>'+money(v.night)+'</td><td><b>'+money(v.hostel+v.food+v.local+v.activity)+'</b></td><td><div class="row" style="justify-content:flex-end"><button type="button" class="btn secondary" data-price-city="'+esc(c.id)+'">Editar</button><button type="button" class="btn primary" data-catalog-add="'+esc(c.id)+'" aria-label="Adicionar '+esc(c.name)+'">+</button></div></td></tr>'}).join('')+
  '</tbody></table><p class="small" style="padding:12px 16px">* Airbnb/noite estima apartamento dividido pelo grupo. Base diária soma hostel, refeições, transportes locais e atividades.</p>';
}
$('catalogSearch').oninput=renderCatalog;
$('catalogList').onclick=e=>{const p=e.target.closest('[data-price-city]'),a=e.target.closest('[data-catalog-add]');if(p)editCity(p.dataset.priceCity);if(a)addCity(a.dataset.catalogAdd)};

function saveDialog(){
 openModal('Guardar proposta de viagem','Publica uma cópia do teu itinerário. As alterações posteriores ao rascunho não afetam a proposta guardada.',
  '<form id="saveForm" class="modal-pad modal-form">'+
   '<div class="field-grid">'+
    '<label class="field">Nome do plano<input type="text" name="name" required maxlength="75" value="'+esc(state.name)+'"></label>'+
    '<label class="field">Proposto por<input type="text" name="author" required maxlength="30" value="'+esc(nickname==='Amigo'?'':nickname)+'" placeholder="Ex.: Marcelo"></label>'+
   '</div>'+
   '<label class="field">Nota curta (opcional)<input type="text" name="notes" maxlength="160" placeholder="Ex.: Sem voos internos e 4 dias em Budapeste"></label>'+
   '<div class="modal-note">'+model.days+' dias · '+money(model.withMargin)+' por pessoa · '+state.people+' viajantes. '+(serverInfo.connected?'Fica visível para todos. Podes continuar a editar o teu itinerário sem alterar esta proposta. Só poderás eliminar a proposta neste navegador.':'Guardado neste dispositivo.')+'</div>'+
   '<div class="modal-actions"><button class="btn primary" type="submit">Guardar proposta</button></div>'+
  '</form>');
 $('saveForm').onsubmit=async e=>{
  e.preventDefault();
  const f=new FormData(e.target);
  const name=(f.get('name')||'').toString().trim().slice(0,75)||state.name;
  const author=(f.get('author')||'').toString().trim().slice(0,30)||nickname||'Grupo';
  const notes=(f.get('notes')||'').toString().trim().slice(0,160);
  nickname=author;
  try{localStorage.setItem(nickKey,nickname);}catch{}
  updateServerBadge();
  const item={id:uid(),name,author,notes,votes:[author],date:new Date().toISOString(),state:{...structuredClone(state),name}};
  closeModal();
  if(serverInfo.connected&&!serverInfo.locked){
   if(!proposalOwnerToken()){toast('Permite guardar dados neste navegador para publicares propostas.');return;}
   try{
    const res=await fetch('/api/saved',{
     method:'POST',
     headers:proposalHeaders(true),
     body:JSON.stringify({item,author,clientId})
    });
    if(res.status===401){lockForAuth();return;}
    if(res.ok){
     const data=await res.json();
     if(data.revision>=serverInfo.revision){serverInfo.revision=data.revision;saved=data.saved;}
     pullGroupState();
     persist();render(false);toast('Proposta de '+author+' guardada para o grupo.');
     return;
    }
    const error=await res.json().catch(()=>({}));toast(error.error||'Não foi possível guardar a proposta.');return;
   }catch{}
   toast('Não foi possível guardar a proposta no grupo. Tenta novamente.');return;
  }
  saved.unshift(item);saved=saved.slice(0,60);persist();render(false);toast('Proposta guardada.');
 };
}

async function voteSavedPlan(id){
 if(serverInfo.connected&&!serverInfo.locked){
  try{
   const res=await fetch('/api/saved/vote',{
    method:'POST',
    headers:proposalHeaders(true),
    body:JSON.stringify({id,author:nickname,clientId})
   });
   if(res.status===401){lockForAuth();return;}
   if(res.ok){
    const data=await res.json();
    if(data.revision>=serverInfo.revision){serverInfo.revision=data.revision;saved=data.saved;}
    pullGroupState();
    persist();render(false);return;
   }
  }catch{}
  toast('Não foi possível guardar no grupo. Tenta novamente.');return;
 }
 const t=saved.find(x=>x.id===id);if(!t)return;
 t.votes=Array.isArray(t.votes)?t.votes:[];
 if(t.votes.includes(nickname))t.votes=t.votes.filter(v=>v!==nickname);
 else t.votes.push(nickname);
 persist();render(false);
}

async function deleteSavedPlan(id){
 const item=saved.find(x=>x.id===id);
 if(!item||!canDeleteSaved(item)){toast('Só podes eliminar as tuas propostas.');return;}
 if(serverInfo.connected&&!serverInfo.locked){
  try{
   const res=await fetch('/api/saved/'+encodeURIComponent(id),{method:'DELETE',headers:proposalHeaders()});
   if(res.status===401){lockForAuth();return;}
   if(res.status===403){toast('Não tens permissão para eliminar esta proposta.');pullGroupState();return;}
   if(res.ok){
    const data=await res.json();
    if(data.revision>=serverInfo.revision){serverInfo.revision=data.revision;saved=data.saved;}
    pullGroupState();
    persist();render(false);toast('Proposta eliminada.');return;
   }
  }catch{}
  toast('Não foi possível guardar no grupo. Tenta novamente.');return;
 }
 saved=saved.filter(x=>x.id!==id);persist();render(false);toast('Proposta eliminada.');
}

function compareDialog(){
 const selected=saved.filter(x=>compareIds.has(x.id)).map(x=>({x,s:normalize(x.state),m:compute(normalize(x.state))}));
 if(selected.length<2){toast('Seleciona pelo menos duas propostas.');return;}
 const rows=[
  ['Percurso',({m})=>m.stops.map(t=>t.c.name+' ('+t.nights+'n)').join(' → ')],
  ['Datas',({s,m})=>dateFmt(s.date)+' – '+dateFmt(m.end)],
  ['Duração',({m})=>m.days+' dias'],
  ['Por pessoa (com margem)',({m})=>money(m.withMargin)],
  ['Total do grupo',({m,s})=>money(m.group)+' · '+s.people+' pessoas'],
  ['Tempo em transportes',({m})=>hours(m.hours)],
  ['Noites em trânsito',({m})=>m.transitNights],
  ['Alojamento / pessoa',({m})=>money(m.categories.hostel)],
  ['Transporte / pessoa',({m})=>money(m.categories.transport+m.categories.baggage)],
  ['Votos',({x})=>String(x.votes?.length||0)]
 ];
 openModal('Comparar propostas','Vê as diferenças entre as propostas selecionadas.', 
  '<div class="modal-pad comparison-scroll"><table class="comparison-table"><thead><tr><th>Critério</th>'+selected.map(({x})=>'<th>'+esc(x.name)+'<small>'+esc(x.author||'Grupo')+'</small></th>').join('')+'</tr></thead><tbody>'+rows.map(([label,fn])=>'<tr><th scope="row">'+esc(label)+'</th>'+selected.map(v=>'<td>'+esc(fn(v))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>');
}

function renderSaved(){
 for(const id of compareIds)if(!saved.some(x=>x.id===id))compareIds.delete(id);
 const compareBtn=$('compareSaved');
 if(compareBtn){compareBtn.disabled=compareIds.size<2;compareBtn.textContent='Comparar ('+compareIds.size+')';}
 const currentTotal=model.withMargin;
 const authorsMap=new Map();
 for(const x of saved){
  const a=(x.author||'Grupo').trim()||'Grupo';
  authorsMap.set(a,(authorsMap.get(a)||0)+1);
 }
 if(savedAuthorFilter!=='all'&&!authorsMap.has(savedAuthorFilter))savedAuthorFilter='all';

 const filterBar=$('savedFilters');
 if(filterBar){
  if(saved.length){
   const authorPills=[
    '<button type="button" class="author-filter-btn '+(savedAuthorFilter==='all'?'active':'')+'" data-saved-author="all">Todos ('+saved.length+')</button>',
    ...[...authorsMap.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'pt')).map(([a,cnt])=>
     '<button type="button" class="author-filter-btn '+(savedAuthorFilter===a?'active':'')+'" data-saved-author="'+esc(a)+'"><span class="author-avatar" style="background:'+authorColor(a)+';width:17px;height:17px;font-size:9.5px">'+esc(a.charAt(0))+'</span>'+esc(a)+' ('+cnt+')</button>'
    )
   ].join('');
   filterBar.innerHTML='<div class="author-filter-pills" role="group" aria-label="Filtrar por autor">'+authorPills+'</div>'+
    '<select id="savedSortSelect" aria-label="Ordenar propostas" style="width:auto;min-height:34px;padding:6px 28px 6px 10px;font-size:12.5px">'+
     '<option value="recent" '+(savedSort==='recent'?'selected':'')+'>Mais recentes</option>'+
     '<option value="votes" '+(savedSort==='votes'?'selected':'')+'>Mais votados</option>'+
     '<option value="price" '+(savedSort==='price'?'selected':'')+'>Menor preço</option>'+
    '</select>';
   filterBar.querySelectorAll('[data-saved-author]').forEach(b=>b.onclick=()=>{savedAuthorFilter=b.dataset.savedAuthor;renderSaved();});
   $('savedSortSelect').onchange=e=>{savedSort=e.target.value;renderSaved();};
  }else filterBar.innerHTML='';
 }

 let list=saved.map(x=>{const s=normalize(x.state),m=compute(s);return {x,s,m};});
 if(savedAuthorFilter!=='all')list=list.filter(({x})=>((x.author||'Grupo').trim()||'Grupo')===savedAuthorFilter);
 if(savedSort==='votes')list.sort((a,b)=>(b.x.votes?.length||0)-(a.x.votes?.length||0));
 else if(savedSort==='price')list.sort((a,b)=>a.m.withMargin-b.m.withMargin);

 $('savedList').innerHTML=list.length?list.map(({x,s,m})=>{
  const author=(x.author||'Grupo').trim()||'Grupo';
  const votes=Array.isArray(x.votes)?x.votes:[];
  const voted=votes.includes(nickname);
  const perDay=m.days?m.withMargin/m.days:0;
  const diff=Math.round(m.withMargin-currentTotal);
  const deltaCls=diff<-5?'cheaper':diff>5?'pricier':'same';
  const deltaText=diff<-5?'−'+money(Math.abs(diff))+' vs. atual':diff>5?'+'+money(diff)+' vs. atual':'Igual ao atual';
  const flights=m.legs.filter(l=>l.mode==='flight').length;
  const trains=m.legs.filter(l=>l.mode==='rail'||l.mode==='nightrail').length;
  const buses=m.legs.filter(l=>l.mode==='bus'||l.mode==='nightbus').length;
  const modeSummary=[flights?flights+' voo'+(flights>1?'s':''):null,trains?trains+' comboio'+(trains>1?'s':''):null,buses?buses+' autocarro'+(buses>1?'s':''):null].filter(Boolean).join(' · ')||'Sem ligações';
  const when=savedDateFmt(x.date);
  return '<article class="panel saved-card">'+
   '<div class="saved-author-row">'+
    '<div class="saved-author-meta">'+authorBadge(author)+(when?'<small>'+esc(when)+'</small>':'')+'</div>'+
    '<button type="button" class="vote-btn '+(voted?'voted':'')+'" data-vote-saved="'+esc(x.id)+'" title="Votos: '+esc(votes.join(', ')||'nenhum')+'">♥ '+votes.length+'</button>'+
   '</div>'+
   '<label class="check"><input type="checkbox" data-compare="'+esc(x.id)+'" '+(compareIds.has(x.id)?'checked':'')+'> Comparar proposta</label>'+
   '<div class="saved-card-top"><h2>'+esc(x.name)+'</h2><span class="delta-badge '+deltaCls+'">'+esc(deltaText)+'</span></div>'+
   (x.notes?'<div class="saved-note">'+esc(x.notes)+'</div>':'')+
   '<div class="saved-metrics"><div><small>Duração</small><strong>'+m.days+' dias</strong></div><div><small>Por dia</small><strong>'+money(perDay)+'</strong></div><div><small>Viajantes</small><strong>'+s.people+'</strong></div></div>'+
   '<div class="saved-route-pills">'+(m.stops.length?m.stops.map(t=>'<span class="route-pill">'+esc(t.c.flag+' '+t.c.name+' · '+t.nights+'n')+'</span>').join(''):'<span class="muted">Sem destinos</span>')+'</div>'+
   '<div class="saved-total-row"><div class="saved-total">'+money(m.withMargin)+'</div><small>por pessoa com margem</small></div>'+
   '<div class="saved-modes">'+esc(modeSummary)+'</div>'+
   '<div class="row" style="margin-top:4px"><button type="button" class="btn primary" style="flex:1" data-load="'+esc(x.id)+'">Abrir cópia</button><button type="button" class="btn secondary" data-share-saved="'+esc(x.id)+'">Partilhar</button>'+(canDeleteSaved(x)?'<button type="button" class="btn danger" data-delete-saved="'+esc(x.id)+'" aria-label="Eliminar proposta" title="Eliminar">'+SVG.close+'</button>':'')+'</div>'+
  '</article>';
 }).join(''):'<div class="empty" style="grid-column:1/-1">Ainda não existem propostas guardadas. Cria o teu roteiro no Planeador e clica em <strong>Guardar</strong> com o teu nome!</div>';
}

$('compareSaved').onclick=compareDialog;
$('savedList').onchange=e=>{
 const b=e.target.closest('[data-compare]');if(!b)return;
 if(b.checked){
  if(compareIds.size>=4){b.checked=false;toast('Podes comparar até quatro propostas.');return;}
  compareIds.add(b.dataset.compare);
 }else compareIds.delete(b.dataset.compare);
 $('compareSaved').disabled=compareIds.size<2;
 $('compareSaved').textContent='Comparar ('+compareIds.size+')';
};
$('savedList').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.voteSaved){voteSavedPlan(b.dataset.voteSaved);return;}
 const id=b.dataset.load||b.dataset.shareSaved||b.dataset.deleteSaved,found=saved.find(x=>x.id===id);if(!found)return;
 if(b.dataset.load){if(!confirm('Abrir uma cópia desta proposta no teu planeador? O teu rascunho atual será substituído; podes usar Desfazer.'))return;change(()=>state=normalize(found.state),'Cópia da proposta de '+(found.author||'Grupo')+' carregada no teu itinerário.');showPage('planner')}
 if(b.dataset.shareSaved)shareDialog(normalize(found.state));
 if(b.dataset.deleteSaved&&canDeleteSaved(found)){
  openModal('Eliminar proposta',found.name+' · '+(found.author||'Grupo'),'<div class="modal-pad"><p class="muted">Esta proposta será removida para todo o grupo. O teu itinerário pessoal mantém-se.</p><div class="modal-actions"><button type="button" class="btn secondary" id="cancelDelete">Cancelar</button><button type="button" class="btn danger" id="confirmDelete">Eliminar proposta</button></div></div>');
  $('cancelDelete').onclick=closeModal;
  $('confirmDelete').onclick=()=>{closeModal();deleteSavedPlan(id);};
 }
};

function shareDialog(plan=state){
 const url=location.origin+location.pathname+'#plan='+encodePlan(plan);
 openModal('Partilhar este plano','Envia uma cópia do percurso para outras pessoas.',
  '<div class="modal-pad modal-form"><label class="field">Link da versão atual<input type="text" id="shareUrl" class="share-link" readonly value="'+esc(url)+'"></label><button type="button" class="btn primary block" id="copyShare">Copiar link</button><div class="modal-note">'+(serverInfo.connected?'Como estás num servidor privado, quem abrir o endereço principal vê e edita o plano partilhado em tempo real. Este link <code>#plan=</code> serve para partilhar um instantâneo fixo.':'O link inclui o estado atual do plano. Quem o abrir pode criar a sua versão editável.')+'</div><button type="button" class="btn secondary" id="shareJSON">Descarregar plano JSON</button></div>');
 $('copyShare').onclick=async()=>{try{await navigator.clipboard.writeText(url);toast('Link copiado.')}catch{$('shareUrl').focus();$('shareUrl').select();try{if(document.execCommand('copy'))toast('Link copiado.');else toast('Selecionado. Usa Ctrl/Cmd+C.')}catch{toast('Selecionado. Usa Ctrl/Cmd+C.')}}};
 $('shareJSON').onclick=()=>download('viagem-europa.json',JSON.stringify(plan,null,2),'application/json');
}

function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
function exportCSV(){
 const csvRow=r=>r.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(';');
 const rows=[['Plano',state.name],['Partida',state.date],['Fim',model.end],['Viajantes',state.people],['Dias',model.days],[],['Orçamento por categoria','Por pessoa (EUR)','Grupo (EUR)'],...cats.map(([k,name])=>[name,model.categories[k].toFixed(2),(model.categories[k]*state.people).toFixed(2)]),['Subtotal',model.total.toFixed(2),(model.total*state.people).toFixed(2)],['Margem em EUR',(model.withMargin-model.total).toFixed(2),((model.withMargin-model.total)*state.people).toFixed(2)],['Total',model.withMargin.toFixed(2),model.group.toFixed(2)],[],['Itinerário','Chegada','Saída','Noites','Alojamento','EUR/noite','Custo estadia + despesas locais (EUR/pessoa)'],...model.stops.map(s=>[s.c.name,s.arrive,s.leave,s.nights,s.stayName||STAY_LABELS[s.stayType]||'Hostel',s.stayRate.toFixed(2),s.total.toFixed(2)]),[],['Ligações','Meio','Partida','Chegada','Horas','Bilhete','Bagagem e acessos','Total/pessoa','Tipo de estimativa'],...model.legs.map(l=>[l.a.name+' – '+l.b.name,MODE_LABELS[l.mode],l.depart,l.arrive,l.hours,l.price,l.extra,l.total,l.customPrice?'Manual':l.kind])];
 const cleaned=rows.map(r=>r.map(x=>typeof x==='string'&&/^[=+@-]/.test(x)?"'"+x:x));
 download('orcamento-europa.csv','\ufeff'+cleaned.map(csvRow).join('\r\n'),'text/csv;charset=utf-8');
}

function renderGuide(){
 const sources=Object.entries(SOURCES).filter(([k])=>['hostel','daily','group','cheap','london','paris','rail','eurostar','eurogroup','pbus','abus','lbus','btrain','ptrain','sleeper','flight','flix','pass','interrail','eta','sziget','health','louvreg','louvre','colosseum','british'].includes(k));
 $('guideBody').innerHTML=[
  ['Metodologia','<p>O catálogo tem '+Object.keys(CITIES).length+' destinos e '+Object.keys(ROUTES).length+' combinações de corredor e modo com estimativas próprias. São valores por pessoa em euros, arredondados para planeamento do verão de 2027, apoiados em referências de 2026 e tarifas de grupo. No separador <b>Alojamentos</b> podes alternar cidade a cidade entre Hostel, Airbnb/Apartamento e Hotel 3★, ou pesquisar propriedades reais para as datas exatas.</p><p style="margin-top:8px">Para rotas sem referência, calcula-se a distância em linha reta, uma correção terrestre e custos por quilómetro. Voos têm uma provisão para bagagem e aeroportos.</p>'],
  ['Orçamento e intervalos','<p>O total inclui a margem selecionada e o intervalo usa variações sobre o custo de cada categoria (alojamentos estimados: 72–145% do valor-base; alojamentos escolhidos com cotação: 95–108%; rotas modeladas: 60–175%). É uma gama ilustrativa, não uma previsão estatística.</p><p style="margin-top:8px">A alimentação cobre todos os dias da viagem, incluindo dias de trânsito. As visitas cobrem as noites em cada cidade; transporte local inclui o último dia.</p>'],
  ['Hostels vs. Airbnb para 10 pessoas','<p>Em cidades reguladas (Londres, Paris, Amesterdão, Barcelona), apartamentos para 10 adultos juntos são raros — usa o botão <b>Airbnb · 2× Apts (5+5)</b> em Alojamentos para procurar dois apartamentos próximos, ou pede cotação de dormitório privado de 10 camas (ex.: '+source('group','catálogo Onefam')+').</p><p style="margin-top:8px">Na Europa Central e de Leste (Praga, Budapeste, Cracóvia, Split), dividir apartamentos grandes fica frequentemente ao mesmo preço ou abaixo de hostels.</p>'],
  ['Documentos, datas e descontos','<p>Confirmem '+source('uk','passaporte')+' e '+source('eta','ETA')+' para o Reino Unido. Levem o '+source('health','Cartão Europeu de Seguro de Doença')+' e verifiquem seguro de viagem.</p><ul><li>'+source('louvre','Louvre')+': menores de 26 anos residentes no EEE podem ter entrada gratuita; confirmem '+source('louvreg','condições para grupos')+'.</li><li>'+source('colosseum','Coliseu')+': tarifa reduzida jovem UE na modalidade indicada.</li><li>'+source('sziget','Sziget (10–14 de agosto de 2027)')+' pode aumentar a procura em Budapeste.</li></ul>'],
  ['Fontes de referência','<p style="margin-bottom:13px">Consultadas em dezembro de 2026. Não constituem propostas de reserva para agosto de 2027.</p><div class="source-list">'+sources.map(([k])=>source(k)).join('')+'</div>']
 ].map(([t,c],i)=>'<section class="panel guide-card '+(i===4?'wide':'')+'"><h2>'+t+'</h2>'+c+'</section>').join('');
}

// Event bindings
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=e=>{e.preventDefault();showPage(b.dataset.page)});
if($('serverBadge'))$('serverBadge').onclick=serverSettingsDialog;
if($('addManualStay'))$('addManualStay').onclick=()=>manualStayDialog();
$('tripName').addEventListener('input',e=>syncTitleSizer(e.target.value));
$('tripName').onchange=e=>change(()=>state.name=e.target.value);
$('editName').onclick=()=>{$('tripName').focus();$('tripName').select()};
$('date').onchange=e=>change(()=>state.date=e.target.value);
$('origin').onchange=e=>change(()=>{state.origin=e.target.value;for(const k of Object.keys(state.legs))if(k.startsWith('start>')||k.endsWith('>end'))delete state.legs[k]});
$('people').onchange=e=>change(()=>state.people=e.target.value);
$('budget').onchange=e=>change(()=>state.budget=e.target.value);
$('settingsButton').onclick=settingsDialog;$('presetButton').onclick=presetDialog;
$('addCityTop').onclick=showAdd;$('addCityBottom').onclick=showAdd;$('newCustom').onclick=()=>customDialog();
$('savePlan').onclick=saveDialog;$('savePlan2').onclick=saveDialog;$('sharePlan').onclick=()=>shareDialog();
$('exportJson').onclick=()=>download('viagem-europa.json',JSON.stringify(state,null,2),'application/json');
$('importJson').onclick=()=>$('fileInput').click();
$('fileInput').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(f.size>150000)throw Error();const raw=JSON.parse(await f.text());if(!Array.isArray(raw.stops)||raw.version!==2)throw Error();change(()=>state=normalize(raw),'Plano importado.');showPage('planner')}catch{toast('Não foi possível ler o plano JSON.')}e.target.value=''};
$('budgetScope').onclick=e=>{const b=e.target.closest('[data-scope]');if(b){scope=b.dataset.scope;renderBudget()}};

$('timelineBar').onclick=e=>{
 const seg=e.target.closest('[data-jump]');if(!seg)return;
 const el=$('stop-'+seg.dataset.jump);
 if(el){el.scrollIntoView({block:'center',behavior:'smooth'});el.classList.add('highlight');setTimeout(()=>el.classList.remove('highlight'),1400);}
};

$('routeList').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.leg){legDialog(b.dataset.leg);return}
 const id=b.dataset.id,t=state.stops.find(x=>x.id===id);if(!t)return;
 const act=b.dataset.act;
 if(act==='plus'||act==='minus')change(()=>t.nights+=act==='plus'?1:-1);
 if(act==='up'||act==='down')change(()=>moveStop(state,id,act==='up'?-1:1));
 if(act==='remove')change(()=>{state.stops=state.stops.filter(x=>x.id!==id)},'Destino removido.');
 if(act==='details')editCity(t.city,t.id);
 if(act==='stays')showPage('stays',t.id);
};
$('routeList').onchange=e=>{const id=e.target.dataset.nightInput;if(id){const t=state.stops.find(x=>x.id===id);if(t)change(()=>t.nights=e.target.value)}};

$('routeList').addEventListener('pointerover',e=>{
 const card=e.target.closest('[data-stop]');
 map?.setHover(card?card.dataset.stop:null);
});
$('routeList').addEventListener('pointerleave',()=>map?.setHover(null));
$('routeList').addEventListener('focusin',e=>{
 const card=e.target.closest('[data-stop]');
 if(card)map?.setHover(card.dataset.stop);
});
$('routeList').addEventListener('focusout',e=>{
 if(!$('routeList').contains(e.relatedTarget))map?.setHover(null);
});

sorter=new RouteSorter($('routeList'),(id,target)=>{
 const index=state.stops.findIndex(t=>t.id===id);
 if(index<0||target<0||target>=state.stops.length||index===target)return;
 change(()=>{const [stop]=state.stops.splice(index,1);state.stops.splice(target,0,stop)},'Percurso reordenado.');
});

showPage(page);
persist();
if(imported)toast('Plano partilhado importado. Podes editar a tua cópia.');
initServerSync();

