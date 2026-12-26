import {CITIES,SOURCES,PRESETS,MODE_LABELS,ROUTES} from './catalog.js';
import {DEFAULTS,preset,normalize,citiesFor,compute,moveStop,uid,encodePlan,decodePlan} from './model.js';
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
 warn:'<svg class="alert-badge" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
 info:'<svg class="alert-badge" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>',
 ok:'<svg class="alert-badge" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>'
};

const iconKey=m=>m==='nightbus'?'bus':m==='nightrail'?'rail':(SVG[m]?m:'manual');
function transportIcon(mode){
 const overnight=['nightbus','nightrail'].includes(mode);
 return '<span class="leg-icon '+mode+'" aria-hidden="true">'+SVG[iconKey(mode)]+(overnight?'<span class="night-moon-dot">'+SVG.moon+'</span>':'')+'</span>';
}

const SEG_COLORS=['#14222e','#d4532b','#0f766e','#2563eb','#6d44b8','#c26a0c','#3d6073','#a64b63'];
const fields=[['hostel','Hostel','€/noite'],['food','Alimentação','€/dia'],['local','Transporte local','€/dia'],['activity','Atividades','€/dia'],['night','Vida noturna','€/saída']];
const cats=[['transport','Transporte interurbano','#2563eb'],['baggage','Bagagem e aeroportos','#60a5fa'],['hostel','Alojamento','#0f766e'],['food','Alimentação','#e09f3e'],['local','Transportes locais','#6da367'],['activity','Visitas e atividades','#7b61b8'],['night','Vida noturna','#d4532b'],['other','Seguro, ETA e extras','#8a9ba9']];
const stateKey='dez-europa-plan-v2',savedKey='dez-europa-saved-v2';
const loadLocal=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
let state=normalize(loadLocal(stateKey,preset('balanced'))),savedRaw=loadLocal(savedKey,[]),saved=Array.isArray(savedRaw)?savedRaw.filter(x=>x&&x.state&&x.id).slice(0,40):[];
let page='planner',scope='person',model,toastTimer,undoState=null,map,sorter;
window.addEventListener('site-theme-change',e=>map?.setTheme(e.detail));
let imported=false;
if(location.hash.startsWith('#plan=')){
 try{state=decodePlan(location.hash.slice(6));imported=true;history.replaceState(null,'',location.pathname+location.search)}catch{/* keep last valid plan */}
}

function persist(){try{localStorage.setItem(stateKey,JSON.stringify(state));localStorage.setItem(savedKey,JSON.stringify(saved))}catch{}}
function toast(message,undo=false){
 $('toast').innerHTML=esc(message)+(undo?' <button type="button" id="undoToast">Desfazer</button>':'');
 $('toast').classList.add('visible');
 if(undo)$('undoToast').onclick=()=>{if(undoState){state=undoState;undoState=null;render();toast('Alteração desfeita.')}};
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),undo?6500:3000);
}

// Preserve keyboard focus across DOM re-renders (e.g. clicking +/− nights or editing inputs)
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
 render();
 restoreFocus(focusSel);
 if(message)toast(message,true);
}

function showPage(p){
 if(!['planner','catalog','saved','guide'].includes(p))return;
 page=p;
 document.querySelectorAll('main.page').forEach(el=>el.classList.toggle('hidden',el.id!==page));
 document.querySelectorAll('.nav-item').forEach(el=>{
  const active=el.dataset.page===p;
  el.classList.toggle('active',active);
  if(active)el.setAttribute('aria-current','page');
  else el.removeAttribute('aria-current');
 });
 $('crumb').textContent={planner:'Planeador',catalog:'Cidades e preços',saved:'Planos guardados',guide:'Guias e fontes'}[p];
 window.scrollTo({top:0,behavior:'instant'});
 render();
}

function render(){
 sorter?.cancel();
 model=compute(state);persist();$('savedCount').textContent=saved.length?saved.length:'';
 if(page==='planner')renderPlanner();
 if(page==='catalog')renderCatalog();
 if(page==='saved')renderSaved();
 if(page==='guide')renderGuide();
}

function kpi(label,value,sub,key=false){
 return '<div class="panel kpi '+(key?'key':'')+'"><div class="kpi-label">'+esc(label)+'</div><div class="kpi-value">'+esc(value)+'</div><small>'+esc(sub)+'</small></div>';
}

function syncTitleSizer(val){
 const sizer=$('tripName').closest('.title-sizer');
 if(sizer)sizer.dataset.value=val||' ';
}

function renderPlanner(){
 const {days,hotelNights,transitNights,withMargin,group,end,hours:time}=model,n=model.stops.length;
 $('tripName').value=state.name;
 syncTitleSizer(state.name);
 $('subtitle').textContent=n?dateFmt(state.date)+' – '+dateFmt(end,true)+' · '+state.people+' viajantes · '+n+' destino'+(n===1?'':'s'):'Escolhe as cidades e constrói o percurso.';
 $('summary').innerHTML=
  kpi('Custo por pessoa',money(withMargin),'Inclui '+state.margin+'% de margem',true)+
  kpi('Total do grupo',money(group),state.people+' pessoas')+
  kpi('Duração',days+' dias',hotelNights+' noites em hostel · '+transitNights+' em trânsito')+
  kpi('Tempo em viagem','~'+hours(time),model.legs.length+' ligações · +3h por voo');

 $('date').value=state.date;$('people').value=state.people;$('budget').value=state.budget;
 const originOpts=Object.values(model.cities).sort((a,b)=>a.name.localeCompare(b.name,'pt')).map(c=>'<option value="'+esc(c.id)+'">'+esc(c.flag+' '+c.name)+'</option>').join('');
 if($('origin').dataset.signature!==originOpts){$('origin').innerHTML=originOpts;$('origin').dataset.signature=originOpts}
 $('origin').value=state.origin;

 $('mapLine').textContent=n?model.cities[state.origin].name+' · '+model.stops.map(x=>x.c.name).join(' · ')+(state.roundTrip?' · '+model.cities[state.origin].name:''):'Seleciona um destino para o mapa.';
 $('routeMap').setAttribute('aria-label','Mapa do percurso: '+$('mapLine').textContent);
 $('routeHint').textContent=n?hotelNights+' noites de estadia, '+transitNights+' em viagem. Arrasta pelo número para reordenar.':'Adiciona o primeiro destino.';

 // Proportional nights bar
 $('timelineBar').innerHTML=n?model.stops.map((v,i)=>'<button type="button" class="timeline-seg" data-jump="'+esc(v.id)+'" style="flex:'+v.nights+';background:'+SEG_COLORS[i%SEG_COLORS.length]+'" title="'+esc(v.c.name+': '+v.nights+' noite'+(v.nights!==1?'s':''))+'"><span>'+esc(v.c.name)+'</span> '+v.nights+'n</button>').join(''):'';

 const legHTML=l=>{
  const label=l.a.id===l.b.id?'Mesmo destino':MODE_LABELS[l.mode];
  const sub=[hours(l.hours)+(l.mode==='flight'?' de voo':''),l.nights?l.nights+' noite'+(l.nights!==1?'s':'')+' em trânsito':null,l.requested==='auto'?'Auto':null].filter(Boolean).join(' · ');
  const tag=l.customPrice?'Manual':l.kind==='model'?'Modelo':l.kind==='reference'?'Ref.':'Manual';
  const tagCls=l.customPrice?'manual':l.kind==='reference'?'ref':'';
  return '<div class="leg">'+transportIcon(l.mode)+'<div class="leg-title"><strong>'+esc(label)+'</strong><small>'+esc(sub)+'</small></div><span class="leg-source '+tagCls+'" title="Origem da estimativa de preço">'+esc(tag)+'</span><span class="leg-price">'+money(l.total)+'</span><button type="button" class="icon-btn" data-leg="'+esc(l.key)+'" aria-label="Editar ligação '+esc(l.a.name+' a '+l.b.name)+'" title="Editar transporte">'+SVG.edit+'</button></div>';
 };

 const origin=model.cities[state.origin];
 let html='<div class="terminal"><span class="terminal-mark" aria-hidden="true">'+SVG.home+'</span><strong>'+esc(origin.flag+' '+origin.name)+'</strong><span class="terminal-meta">Partida · '+esc(dateFmt(state.date))+'</span></div>';
 if(!n)html+='<div class="empty">Adiciona cidades para calcular transportes e alojamento.</div>';
 model.stops.forEach((v,i)=>{
  html+='<div class="route-destination" data-sort-id="'+esc(v.id)+'">'+legHTML(model.legs[i]);
  html+='<article class="stop" id="stop-'+esc(v.id)+'" data-stop="'+esc(v.id)+'">'+
   '<div class="stop-main">'+
    '<button type="button" class="drag stop-number" data-drag="'+esc(v.id)+'" aria-label="Arrastar '+esc(v.c.name)+'" title="Arrastar para reordenar (ou usar setas ↑/↓)"><span class="drag-grip" aria-hidden="true">⠿</span><span aria-hidden="true">'+(i+1)+'</span></button>'+
    '<div class="stop-info"><strong>'+esc(v.c.flag+' '+v.c.name)+'</strong><div class="stop-meta-line"><span>'+esc(v.c.country)+'</span><span>·</span><span class="stop-date">'+esc(dateFmt(v.arrive)+' – '+dateFmt(v.leave))+'</span></div></div>'+
    '<div class="nights-wrap"><small>Noites</small><div class="stepper"><button type="button" data-act="minus" data-id="'+v.id+'" aria-label="Menos uma noite em '+esc(v.c.name)+'" '+(v.nights<=1?'disabled':'')+'>−</button><input type="number" min="1" max="60" aria-label="Noites em '+esc(v.c.name)+'" data-night-input="'+v.id+'" value="'+v.nights+'"><button type="button" data-act="plus" data-id="'+v.id+'" aria-label="Mais uma noite em '+esc(v.c.name)+'" '+(v.nights>=60?'disabled':'')+'>+</button></div></div>'+
    '<div class="stop-cost">'+money(v.total)+'<small>estadia e dia</small></div>'+
   '</div>'+
   '<div class="stop-more">'+
    '<div class="stop-chips"><span>'+money(v.c.hostel)+'/noite</span><span>·</span><span>'+money(v.c.food+v.c.local+v.c.activity)+'/dia</span><span>·</span><span>'+v.outings+' saída'+(v.outings!==1?'s':'')+'</span></div>'+
    '<div class="stop-foot-actions">'+
     '<button type="button" class="stop-edit-btn" data-act="details" data-id="'+v.id+'">Editar custos</button>'+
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

function renderBudget(){
 const factor=scope==='group'?state.people:1,total=model.total*factor,withMargin=model.withMargin*factor,target=state.budget*factor,remaining=target-withMargin;
 document.querySelectorAll('[data-scope]').forEach(x=>x.classList.toggle('active',x.dataset.scope===scope));
 const costs=cats.map(([k,label,color])=>[label,model.categories[k]*factor,color]);
 $('budgetBody').innerHTML=
  '<div class="budget-inner">'+
   '<small>Total estimado '+(scope==='group'?'para '+state.people+' pessoas':'por pessoa')+'</small>'+
   '<div class="budget-big">'+money(withMargin)+'</div>'+
   '<small class="tabular">'+money(total)+' antes da margem</small>'+
   '<div class="stackbar" aria-label="Divisão do orçamento">'+costs.filter(r=>r[1]>0).map(([label,v,color])=>'<span title="'+esc(label+': '+money(v))+'" style="width:'+(v/Math.max(1,total)*100)+'%;background:'+color+'"></span>').join('')+'</div>'+
   costs.map(([label,v,color])=>'<div class="budget-line"><span class="cat"><i class="dot" style="background:'+color+'"></i>'+esc(label)+'</span><strong>'+money(v)+'</strong></div>').join('')+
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
 if(model.routeWarnings)warn(model.routeWarnings+' ligação(ões) sem referência específica ou com condição especial. Confirmar existência, duração, escalas e horários.');
 if(model.legs.some(l=>l.mode==='flight'&&l.kind==='model'))warn('Alguns voos podem exigir escala. A estimativa não garante voo direto.');
 if(model.legs.some(l=>l.hours>17))warn('Uma ligação ultrapassa 17h de viagem. Ajusta as noites em trânsito se necessário.');
 if(model.stops.some(t=>t.city==='budapest'&&t.arrive<'2027-08-15'&&t.leave>'2027-08-10'))warn('Budapeste coincide com o '+source('sziget','Sziget (10–14 agosto)')+'. Os alojamentos sobem muito.');
 if(model.stops.some(t=>t.city==='edinburgh'&&t.arrive.slice(5,7)==='08'))warn('Edimburgo tem forte procura de alojamentos em agosto (Fringe Festival).');
 if(model.visitingUK)info('Levar passaporte e confirmar '+source('eta','ETA britânica')+' se aplicável.');
 if(state.people>=10&&model.stops.length)info('Pedir cotação para quartos completos (10 ou 6+4 lugares) e reservas em grupo.');
 if(!items.length)items.push(['ok','Sem alertas neste roteiro. Confirmar preços e horários antes de reservar.']);
 $('alertsPanel').innerHTML='<h2>A verificar</h2><ul>'+items.map(([type,text])=>'<li class="'+type+'">'+SVG[type]+'<span>'+text+'</span></li>').join('')+'</ul>';
}

function openModal(title,sub,content){
 $('modalTitle').textContent=title;$('modalSub').textContent=sub;$('modalBody').innerHTML=content;
 if(!$('modal').open)$('modal').showModal();
 $('modal').scrollTop=0;
}
const closeModal=()=>$('modal').close();
$('modalClose').onclick=closeModal;
$('modal').addEventListener('click',e=>{if(e.target===$('modal')){const r=$('modal').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal()}});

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
 change(()=>state.stops.push({id:uid(),city:id,nights:2,outings:null}),'Destino adicionado.');
 const last=state.stops.at(-1);
 requestAnimationFrame(()=>$('stop-'+last.id)?.scrollIntoView({block:'center',behavior:'smooth'}));
}

function priceFields(c){
 return fields.map(([k,label,units])=>'<label class="field">'+esc(label)+'<div class="input-with-unit"><input name="'+k+'" type="number" min="0" max="3000" step="0.5" required value="'+esc(c[k])+'"><span>'+units+'</span></div></label>').join('');
}

function editCity(id,stopId=null){
 const city=citiesFor(state)[id];if(!city)return;const c={...city,...state.rates[id]},v=stopId?model.stops.find(x=>x.id===stopId):null;
 openModal('Custos · '+city.flag+' '+city.name,v?dateFmt(v.arrive)+' – '+dateFmt(v.leave)+' · '+v.nights+' noites':'Valores-padrão desta cidade no teu plano.',
  '<form id="costForm" class="modal-pad modal-form"><div class="field-grid">'+priceFields(c)+'</div>'+
  (v?'<label class="field">Número de saídas à noite<input name="outings" type="number" min="0" max="60" step="1" placeholder="Automático ('+v.outings+')" value="'+esc(state.stops.find(x=>x.id===stopId).outings??'')+'"><small>Deixa vazio para estimar pelo número de noites.</small></label>':'')+
  '<div class="modal-note">Estes preços por pessoa aplicam-se a todas as estadias nesta cidade. Para um quarto privado, divide o valor total pelo número de ocupantes. '+(city.source?source(city.source,'Referência de alojamento')+' · '+source('daily','Guias de custos'):'Cidade adicionada manualmente.')+'</div>'+
  (v&&city.attractions.length?'<div><h3>Sugestões de visita</h3><ul style="padding-left:20px;margin:6px 0;color:var(--text-soft);font-size:13.5px">'+city.attractions.map(a=>'<li>'+esc(a)+'</li>').join('')+'</ul>'+(city.id==='paris'?'<p class="small">'+source('louvreg','Confirmar reserva para grupos no Louvre')+'</p>':'')+'</div>':'')+
  '<div class="modal-actions"><button type="button" class="btn quiet" id="resetCity">Repor estimativas</button><button class="btn primary" type="submit">Aplicar preços</button></div></form>');
 $('costForm').onsubmit=e=>{e.preventDefault();const f=new FormData(e.target);change(()=>{state.rates[id]=Object.fromEntries(fields.map(([k])=>[k,Number(f.get(k))]));if(v)state.stops.find(x=>x.id===stopId).outings=f.get('outings')===''?null:Number(f.get('outings'))},'Preços atualizados.');closeModal()};
 $('resetCity').onclick=()=>{change(()=>{delete state.rates[id];if(v)state.stops.find(x=>x.id===stopId).outings=null},'Estimativas repostas.');closeModal()};
}

function customDialog(addAfter=false){
 openModal('Criar cidade própria','Os preços serão utilizados nesta viagem e ficam guardados neste navegador.',
  '<form id="customForm" class="modal-pad modal-form"><div class="field-grid"><label class="field">Cidade<input name="name" type="text" maxlength="55" placeholder="Ex.: Dresden" required></label><label class="field">País<input name="country" type="text" maxlength="55" placeholder="Ex.: Alemanha" required></label></div><div class="field-grid">'+priceFields({hostel:40,food:27,local:6,activity:8,night:28})+'</div><label class="field">Conectividade terrestre<select name="zone"><option value="continental">Continente europeu</option><option value="uk">Grã-Bretanha</option><option value="island">Ilha / acesso sobretudo por avião</option><option value="busonly">Principalmente autocarro (comboio limitado)</option></select></label><div class="field-grid"><label class="field">Latitude (opcional)<input type="number" step="any" name="lat" min="-85" max="85" placeholder="Ex.: 51.05"></label><label class="field">Longitude (opcional)<input type="number" step="any" name="lon" min="-180" max="180" placeholder="Ex.: 13.74"></label></div><div class="modal-note">Com as duas coordenadas, a cidade aparece no mapa e os trajetos recebem estimativas por distância. Sem coordenadas, usa uma ligação manual.</div><div class="modal-actions"><button class="btn primary">Criar'+(addAfter?' e adicionar':'')+'</button></div></form>');
 $('customForm').onsubmit=e=>{
  e.preventDefault();const f=new FormData(e.target),id='custom-'+uid(),lat=f.get('lat'),lon=f.get('lon');
  if((lat===''&&lon!=='')||(lon===''&&lat!=='')){toast('Introduz as duas coordenadas ou deixa ambas vazias.');return}
  change(()=>{state.custom[id]={id,name:f.get('name'),country:f.get('country'),zone:f.get('zone'),lat:lat===''?null:Number(lat),lon:lon===''?null:Number(lon),...Object.fromEntries(fields.map(([k])=>[k,Number(f.get(k))]))};if(addAfter)state.stops.push({id:uid(),city:id,nights:2,outings:null})},'Cidade criada.');closeModal();
 };
}

// Visual transport comparison cards inside legDialog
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
   '<div class="modal-note">Deixa os campos vazios para usar as estimativas. Uma noite em trânsito aumenta a duração sem adicionar noite de hostel. Voo inclui bagagem e acessos definidos em Preferências.</div>'+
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
 openModal('Percursos sugeridos','Escolhe um ponto de partida. Guarda uma versão do plano atual se quiseres compará-lo depois.',
  '<div class="modal-pad choice-list">'+PRESETS.map(p=>{
   const m=compute(preset(p.id,state));
   const route=p.stops.map(([c,n])=>CITIES[c].name+' '+n+'n').join(' · ');
   return '<button type="button" class="choice" data-preset="'+p.id+'"><span class="choice-main"><span><strong>'+esc(p.name)+(p.tag?' <span class="in-route-pill">'+esc(p.tag)+'</span>':'')+'</strong><small>'+esc(route)+'</small></span></span><span class="choice-price"><b>'+money(m.withMargin)+'</b><small>'+m.days+' dias · '+p.stops.length+' cid.</small></span></button>';
  }).join('')+'<button type="button" class="btn secondary block" id="blankPlan">Começar sem destinos</button></div>');
 $('modalBody').querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>{const p=b.dataset.preset;change(()=>state=preset(p,state),'Percurso carregado.');closeModal()});
 $('blankPlan').onclick=()=>{change(()=>{state.stops=[];state.legs={};state.name='Nova viagem'},'Novo plano.');closeModal()};
}

function renderCatalog(){
 const norm=t=>t.toLocaleLowerCase('pt').normalize('NFD').replace(/\p{Diacritic}/gu,''),q=norm($('catalogSearch').value||'');
 const city=Object.values(model.cities).filter(c=>norm(c.name+' '+c.country+' '+c.id).includes(q)).sort((a,b)=>a.name.localeCompare(b.name,'pt'));
 const inRoute=new Set(state.stops.map(s=>s.city));
 $('catalogCount').textContent=city.length+' de '+Object.keys(model.cities).length+' cidades';
 $('catalogList').innerHTML='<table class="catalog-table"><thead><tr><th>Destino</th><th>Hostel/noite</th><th>Comida/dia</th><th>Local/dia</th><th>Visitas/dia</th><th>Noite/saída</th><th>Base diária*</th><th>Ações</th></tr></thead><tbody>'+
  city.map(c=>{const v={...c,...state.rates[c.id]};return '<tr><td><strong>'+esc(c.flag+' '+c.name)+'</strong>'+(inRoute.has(c.id)?'<span class="in-route-pill">No roteiro</span>':'')+'<small>'+esc(c.country)+(state.rates[c.id]?' · editado':'')+'</small></td>'+fields.map(([k])=>'<td>'+money(v[k])+'</td>').join('')+'<td><b>'+money(v.hostel+v.food+v.local+v.activity)+'</b></td><td><div class="row" style="justify-content:flex-end"><button type="button" class="btn secondary" data-price-city="'+esc(c.id)+'">Editar</button><button type="button" class="btn primary" data-catalog-add="'+esc(c.id)+'" aria-label="Adicionar '+esc(c.name)+'">+</button></div></td></tr>'}).join('')+
  '</tbody></table><p class="small" style="padding:12px 16px">* Hostel, refeições, transportes locais e atividades. Transportes interurbanos, saídas à noite e extras calculados à parte.</p>';
}
$('catalogSearch').oninput=renderCatalog;
$('catalogList').onclick=e=>{const p=e.target.closest('[data-price-city]'),a=e.target.closest('[data-catalog-add]');if(p)editCity(p.dataset.priceCity);if(a)addCity(a.dataset.catalogAdd)};

function saveDialog(){
 openModal('Guardar uma versão','Cria uma cópia do teu roteiro e das estimativas atuais.',
  '<form id="saveForm" class="modal-pad modal-form"><label class="field">Nome do plano<input type="text" name="name" required maxlength="75" value="'+esc(state.name)+'"></label><div class="modal-note">'+model.days+' dias · '+money(model.withMargin)+' por pessoa · '+state.people+' viajantes. Guardado apenas neste dispositivo.</div><div class="modal-actions"><button class="btn primary">Guardar versão</button></div></form>');
 $('saveForm').onsubmit=e=>{e.preventDefault();const name=new FormData(e.target).get('name');saved.unshift({id:uid(),name,date:new Date().toISOString(),state:{...structuredClone(state),name}});saved=saved.slice(0,40);persist();closeModal();render();toast('Versão guardada.')};
}

function renderSaved(){
 const currentTotal=model.withMargin;
 $('savedList').innerHTML=saved.length?saved.map(x=>{
  const s=normalize(x.state),m=compute(s);
  const perDay=m.days?m.withMargin/m.days:0;
  const diff=Math.round(m.withMargin-currentTotal);
  const deltaCls=diff<-5?'cheaper':diff>5?'pricier':'same';
  const deltaText=diff<-5?'−'+money(Math.abs(diff))+' vs. atual':diff>5?'+'+money(diff)+' vs. atual':'Igual ao atual';
  const flights=m.legs.filter(l=>l.mode==='flight').length;
  const trains=m.legs.filter(l=>l.mode==='rail'||l.mode==='nightrail').length;
  const buses=m.legs.filter(l=>l.mode==='bus'||l.mode==='nightbus').length;
  const modeSummary=[flights?flights+' voo'+(flights>1?'s':''):null,trains?trains+' comboio'+(trains>1?'s':''):null,buses?buses+' autocarro'+(buses>1?'s':''):null].filter(Boolean).join(' · ')||'Sem ligações';
  return '<article class="panel saved-card">'+
   '<div class="saved-card-top"><h2>'+esc(x.name)+'</h2><span class="delta-badge '+deltaCls+'">'+esc(deltaText)+'</span></div>'+
   '<div class="saved-metrics"><div><small>Duração</small><strong>'+m.days+' dias</strong></div><div><small>Por dia</small><strong>'+money(perDay)+'</strong></div><div><small>Viajantes</small><strong>'+s.people+'</strong></div></div>'+
   '<div class="saved-route-pills">'+(m.stops.length?m.stops.map(t=>'<span class="route-pill">'+esc(t.c.flag+' '+t.c.name+' · '+t.nights+'n')+'</span>').join(''):'<span class="muted">Sem destinos</span>')+'</div>'+
   '<div class="saved-total-row"><div class="saved-total">'+money(m.withMargin)+'</div><small>por pessoa com margem</small></div>'+
   '<div class="saved-modes">'+esc(modeSummary)+'</div>'+
   '<div class="row" style="margin-top:4px"><button type="button" class="btn primary" style="flex:1" data-load="'+esc(x.id)+'">Abrir</button><button type="button" class="btn secondary" data-share-saved="'+esc(x.id)+'">Partilhar</button><button type="button" class="btn danger" data-delete-saved="'+esc(x.id)+'" aria-label="Eliminar versão" title="Eliminar">'+SVG.close+'</button></div>'+
  '</article>';
 }).join(''):'<div class="empty" style="grid-column:1/-1">Ainda não guardaste versões. Guarda o plano atual antes de experimentar outro roteiro.</div>';
}

$('savedList').onclick=e=>{
 const b=e.target.closest('button');if(!b)return;
 const id=b.dataset.load||b.dataset.shareSaved||b.dataset.deleteSaved,found=saved.find(x=>x.id===id);if(!found)return;
 if(b.dataset.load){change(()=>state=normalize(found.state),'Plano carregado.');showPage('planner')}
 if(b.dataset.shareSaved)shareDialog(normalize(found.state));
 if(b.dataset.deleteSaved){
  openModal('Eliminar versão',found.name,'<div class="modal-pad"><p class="muted">A versão guardada será removida deste navegador. O plano atual mantém-se.</p><div class="modal-actions"><button type="button" class="btn secondary" id="cancelDelete">Cancelar</button><button type="button" class="btn danger" id="confirmDelete">Eliminar versão</button></div></div>');
  $('cancelDelete').onclick=closeModal;
  $('confirmDelete').onclick=()=>{saved=saved.filter(x=>x.id!==id);closeModal();render();toast('Versão eliminada.')};
 }
};

function shareDialog(plan=state){
 const url=location.origin+location.pathname+'#plan='+encodePlan(plan);
 openModal('Partilhar este plano','Envia uma cópia do percurso para outras pessoas.',
  '<div class="modal-pad modal-form"><label class="field">Link da versão atual<input type="text" id="shareUrl" class="share-link" readonly value="'+esc(url)+'"></label><button type="button" class="btn primary block" id="copyShare">Copiar link</button><div class="modal-note">O link inclui o estado atual do plano. Quem o abrir pode criar a sua versão editável, desde que tenha acesso ao site. As alterações não são sincronizadas entre dispositivos. Também podes exportar o orçamento para o Google Sheets.</div><button type="button" class="btn secondary" id="shareJSON">Descarregar plano JSON</button></div>');
 $('copyShare').onclick=async()=>{try{await navigator.clipboard.writeText(url);toast('Link copiado.')}catch{$('shareUrl').focus();$('shareUrl').select();try{if(document.execCommand('copy'))toast('Link copiado.');else toast('Selecionado. Usa Ctrl/Cmd+C.')}catch{toast('Selecionado. Usa Ctrl/Cmd+C.')}}};
 $('shareJSON').onclick=()=>download('viagem-europa.json',JSON.stringify(plan,null,2),'application/json');
}

function download(name,content,type){const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
function exportCSV(){
 const csvRow=r=>r.map(x=>'"'+String(x??'').replace(/"/g,'""')+'"').join(';');
 const rows=[['Plano',state.name],['Partida',state.date],['Fim',model.end],['Viajantes',state.people],['Dias',model.days],[],['Orçamento por categoria','Por pessoa (EUR)','Grupo (EUR)'],...cats.map(([k,name])=>[name,model.categories[k].toFixed(2),(model.categories[k]*state.people).toFixed(2)]),['Subtotal',model.total.toFixed(2),(model.total*state.people).toFixed(2)],['Margem em EUR',(model.withMargin-model.total).toFixed(2),((model.withMargin-model.total)*state.people).toFixed(2)],['Total',model.withMargin.toFixed(2),model.group.toFixed(2)],[],['Itinerário','Chegada','Saída','Noites','Custo estadia + despesas locais (EUR/pessoa)'],...model.stops.map(s=>[s.c.name,s.arrive,s.leave,s.nights,s.total.toFixed(2)]),[],['Ligações','Meio','Partida','Chegada','Horas','Bilhete','Bagagem e acessos','Total/pessoa','Tipo de estimativa'],...model.legs.map(l=>[l.a.name+' – '+l.b.name,MODE_LABELS[l.mode],l.depart,l.arrive,l.hours,l.price,l.extra,l.total,l.customPrice?'Manual':l.kind])];
 const cleaned=rows.map(r=>r.map(x=>typeof x==='string'&&/^[=+@-]/.test(x)?"'"+x:x));
 download('orcamento-europa.csv','\ufeff'+cleaned.map(csvRow).join('\r\n'),'text/csv;charset=utf-8');
}

function renderGuide(){
 const sources=Object.entries(SOURCES).filter(([k])=>['hostel','daily','group','cheap','london','paris','rail','eurostar','eurogroup','pbus','abus','lbus','btrain','ptrain','sleeper','flight','flix','pass','interrail','eta','sziget','health','louvreg','louvre','colosseum','british'].includes(k));
 $('guideBody').innerHTML=[
  ['Metodologia','<p>O catálogo tem '+Object.keys(CITIES).length+' destinos e '+Object.keys(ROUTES).length+' combinações de corredor e modo com estimativas próprias. São valores por pessoa em euros, arredondados para planeamento do verão de 2027, apoiados em referências de 2026 e tarifas de grupo. Alojamento, alimentação, transportes locais, atividades e saídas são separados. As noites de hostel e as noites em trânsito determinam as datas.</p><p style="margin-top:8px">Para rotas sem referência, calcula-se a distância em linha reta, uma correção terrestre e custos por quilómetro. Voos têm uma provisão para bagagem e aeroportos. O modo automático equilibra tempo e custo segundo as Preferências. Não há pesquisa de horários, escalas ou cotações em tempo real.</p>'],
  ['Orçamento e intervalos','<p>O total inclui a margem selecionada e o intervalo usa variações sobre o custo de cada categoria (hostels: 72–145% do valor-base; rotas modeladas: 60–175%). É uma gama ilustrativa, não uma previsão estatística. No preço de bilhete introduzido manualmente, o intervalo mantém esse valor fixo.</p><p style="margin-top:8px">A alimentação cobre todos os dias da viagem, incluindo dias de trânsito. As visitas cobrem as noites em cada cidade; transporte local inclui o último dia. Trata-se de uma aproximação.</p>'],
  ['Reservar para 10 pessoas','<p>Peçam preço total de quartos exclusivos, por exemplo 10 camas no mesmo dormitório ou dois quartos de 6 e 4. Confirmem as taxas, roupa de cama, regras de grupo, caução e cancelamento. O preço por cama pode diferir do preço do quarto inteiro. Comparem com o '+source('group','catálogo Onefam')+'.</p><p style="margin-top:8px">O '+source('eurogroup','Eurostar aceita pedidos de grupo para dez passageiros pagantes')+'. Confiram com as operadoras a disponibilidade de dez lugares, bagagem e ligações.</p>'],
  ['Documentos, datas e descontos','<p>Confirmem '+source('uk','passaporte')+' e '+source('eta','ETA')+' para o Reino Unido. Levem o '+source('health','Cartão Europeu de Seguro de Doença')+' e verifiquem seguro de viagem.</p><ul><li>'+source('louvre','Louvre')+': menores de 26 anos residentes no EEE podem ter entrada gratuita; confirmem '+source('louvreg','condições para grupos')+'.</li><li>'+source('colosseum','Coliseu')+': tarifa reduzida jovem UE na modalidade indicada.</li><li>'+source('sziget','Sziget (10–14 de agosto de 2027)')+' pode aumentar a procura em Budapeste.</li></ul>'],
  ['Fontes de referência','<p style="margin-bottom:13px">Consultadas em dezembro de 2026. Não constituem propostas de reserva para agosto de 2027.</p><div class="source-list">'+sources.map(([k])=>source(k)).join('')+'</div>']
 ].map(([t,c],i)=>'<section class="panel guide-card '+(i===4?'wide':'')+'"><h2>'+t+'</h2>'+c+'</section>').join('');
}

// Event bindings
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=e=>{e.preventDefault();showPage(b.dataset.page)});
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
};
$('routeList').onchange=e=>{const id=e.target.dataset.nightInput;if(id){const t=state.stops.find(x=>x.id===id);if(t)change(()=>t.nights=e.target.value)}};

// Sync stop card hover ↔ map marker highlight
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

render();
if(imported)toast('Plano partilhado importado. Podes editar a tua cópia.');
