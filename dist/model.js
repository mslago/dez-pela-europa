import {CITIES, ROUTES, PRESETS, PASS_PRICES, MODE_LABELS} from './catalog.js';
const clamp=(v,min,max,d)=> Number.isFinite(Number(v))&&v!==''&&v!==null&&v!==undefined?Math.min(max,Math.max(min,Number(v))):d;
const int=(v,min,max,d)=>Math.round(clamp(v,min,max,d));
const key=(a,b)=>a+'>'+b;
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
const clean=(s,n)=>String(s??'').trim().slice(0,n);
const channels=['hostel','food','local','activity','night'];
const REGULATED_AIRBNB=new Set(['london','paris','amsterdam','barcelona','edinburgh','dublin','zurich','geneva','copenhagen','oslo','reykjavik','venice']);
export const STAY_LABELS={hostel:'Hostel',airbnb:'Airbnb / Apart.',hotel:'Hotel 3★'};
export function stayEstimatesFor(c){
 const base=Number(c?.hostel??40);
 const airbnbFactor=REGULATED_AIRBNB.has(c?.id)?1.18:base<=36?0.97:1.06;
 return {
  hostel:base,
  airbnb:Math.max(12,Math.round(base*airbnbFactor)),
  hotel:Math.max(18,Math.round(base*1.45))
 };
}
const safeUrl=u=>{const s=clean(u,450);return /^https?:\/\//i.test(s)?s:'';};
export const uid=()=>Math.random().toString(36).slice(2,10)+Date.now().toString(36).slice(-4);
export const DEFAULTS={version:2,name:'Verão pela Europa',date:'2027-08-12',people:10,budget:2250,margin:10,origin:'lisbon',roundTrip:true,bag:30,airport:21,insurance:30,misc:20,eta:25,allowNight:true,preference:'balanced',custom:{},rates:{},stops:[],legs:{}};
export function preset(id,base=DEFAULTS){
 const p=PRESETS.find(x=>x.id===id)||PRESETS[0];
 const s={...base,origin:'lisbon',roundTrip:true,date:'2027-08-12',name:p.name,stops:p.stops.map(([city,nights])=>({id:uid(),city,nights,outings:null,stayType:'hostel',stayPrice:null,stayName:'',stayUrl:''})),legs:{}};
 const ids=['start',...s.stops.map(x=>x.id),'end'];
 p.modes.forEach((mode,i)=>s.legs[key(ids[i],ids[i+1])]={mode});
 return s;
}
export function normalize(raw){
 raw=plain(raw);const s={...DEFAULTS};
 s.name=clean(raw.name,75)||s.name;
 s.date=/^20\d\d-\d\d-\d\d$/.test(raw.date)&&!isNaN(Date.parse(raw.date))&&new Date(raw.date+'T00:00:00Z').toISOString().slice(0,10)===raw.date?raw.date:s.date;
 s.people=int(raw.people,1,100,10);s.budget=int(raw.budget,0,100000,2250);
 s.margin=int(raw.margin,0,50,10);s.roundTrip=raw.roundTrip!==false;s.allowNight=raw.allowNight!==false;
 s.preference=['balanced','cheap','fast'].includes(raw.preference)?raw.preference:'balanced';
 for(const f of ['bag','airport','insurance','misc','eta'])s[f]=clamp(raw[f],0,5000,DEFAULTS[f]);
 s.custom={};Object.entries(plain(raw.custom)).slice(0,60).forEach(([id,c])=>{
  if(!/^custom-[a-zA-Z0-9-]+$/.test(id)||!c||typeof c!=='object')return;
  const name=clean(c.name,55),country=clean(c.country,55);if(!name)return;
  const has=c.lat!==null&&c.lon!==null&&c.lat!==''&&c.lon!==''&&Number.isFinite(Number(c.lat))&&Number.isFinite(Number(c.lon));
  const b={id,name,country,flag:'📍',lat:has?clamp(c.lat,-85,85,null):null,lon:has?clamp(c.lon,-180,180,null):null,zone:['continental','uk','island','busonly'].includes(c.zone)?c.zone:'continental',attractions:[],source:null};
  for(const f of channels)b[f]=clamp(c[f],0,3000,{hostel:40,food:27,local:6,activity:8,night:28}[f]);
  s.custom[id]=b;
 });
 const cities={...CITIES,...s.custom};
 s.origin=Object.hasOwn(cities,raw.origin)?raw.origin:'lisbon';
 s.rates={};for(const [id,r] of Object.entries(plain(raw.rates)))if(Object.hasOwn(cities,id)){
   const prices={}; for(const f of channels)if(r?.[f]!==''&&r?.[f]!==null&&r?.[f]!==undefined&&Number.isFinite(Number(r[f])))prices[f]=clamp(r[f],0,3000,0);
   if(Object.keys(prices).length)s.rates[id]=prices;
 }
 const used=new Set();s.stops=(Array.isArray(raw.stops)?raw.stops:[]).slice(0,40).filter(x=>x&&Object.hasOwn(cities,x.city)).map(x=>{
   let id=clean(x.id,45);if(!/^[a-zA-Z0-9-]+$/.test(id)||used.has(id)||id==='start'||id==='end')id=uid();used.add(id);
   const stayType=['hostel','airbnb','hotel'].includes(x.stayType)?x.stayType:'hostel';
   const stayPrice=x.stayPrice===null||x.stayPrice===undefined||x.stayPrice===''||!Number.isFinite(Number(x.stayPrice))?null:clamp(x.stayPrice,0,5000,0);
   return {id,city:x.city,nights:int(x.nights,1,60,2),outings:x.outings===null||x.outings===undefined||x.outings===''?null:int(x.outings,0,60,0),stayType,stayPrice,stayName:clean(x.stayName,85),stayUrl:safeUrl(x.stayUrl),stayQuote:x.stayQuote&&typeof x.stayQuote==='object'?{checkin:clean(x.stayQuote.checkin,10),checkout:clean(x.stayQuote.checkout,10),people:int(x.stayQuote.people,0,100,0)}:null};
 });
 const valid=new Set(['start','end',...used]);s.legs={};for(const [k,v] of Object.entries(plain(raw.legs)).slice(0,300)){
   const [a,b,...rest]=k.split('>');if(rest.length||!valid.has(a)||!valid.has(b)||a===b||!v||typeof v!=='object')continue;
   const o={mode:Object.hasOwn(MODE_LABELS,v.mode)?v.mode:'auto'};
   if(v.price!==null&&v.price!==undefined&&v.price!==''&&Number.isFinite(Number(v.price)))o.price=clamp(v.price,0,20000,0);
   if(v.hours!==null&&v.hours!==undefined&&v.hours!==''&&Number.isFinite(Number(v.hours)))o.hours=clamp(v.hours,0,240,0);
   if(v.nights!==null&&v.nights!==undefined&&v.nights!==''&&Number.isFinite(Number(v.nights)))o.nights=int(v.nights,0,7,0);
   if(v.reservation!==null&&v.reservation!==undefined&&v.reservation!==''&&Number.isFinite(Number(v.reservation)))o.reservation=clamp(v.reservation,0,500,0);
   s.legs[k]=o;
 }
 return s;
}
export const citiesFor=s=>({...CITIES,...s.custom});
export function distance(a,b){
 if(!a||!b||[a.lat,a.lon,b.lat,b.lon].some(v=>v==null||!Number.isFinite(v)))return null;
 const r=Math.PI/180,p1=a.lat*r,p2=b.lat*r,dlat=p2-p1,dlon=(b.lon-a.lon)*r;
 const h=Math.sin(dlat/2)**2+Math.cos(p1)*Math.cos(p2)*Math.sin(dlon/2)**2;
 return 6371*2*Math.asin(Math.min(1,Math.sqrt(h)));
}
const round5=v=>Math.max(5,Math.round(v/5)*5);
export function optionsFor(a,b,s){
 if(a.id===b.id)return [{mode:'manual',price:0,hours:0,nights:0,source:null,kind:'same',reservation:0}];
 const d=distance(a,b),sameUK=a.zone==='uk'&&b.zone==='uk',crossUK=(a.zone==='uk')!==(b.zone==='uk');
 const island=a.zone==='island'||b.zone==='island',allowRail=!island&&a.zone!=='busonly'&&b.zone!=='busonly',allowBus=!island;
 const opts=[];
 for(const mode of ['rail','bus','nightbus','nightrail','flight']){
  const ref=ROUTES[[a.id,b.id].sort().join(':')+':'+mode],nightMode=mode==='nightbus'||mode==='nightrail';
  if(ref){opts.push({...ref,mode,nights:nightMode?1:0,kind:'reference'});continue;}
  if(d==null)continue;
  const groundKm=d*(crossUK?1.38:1.26),baseFlight=round5(55+0.043*d + (island?15:0)),railHours=groundKm/90+(crossUK?2:0.6),busHours=groundKm/66+(crossUK?2:0.6);
  if(mode==='flight' && d>250){opts.push({mode,price:baseFlight,hours:Math.round((0.7+d/750)*10)/10,nights:0,source:'flight',kind:'model',reservation:0});}
  if(mode==='rail'&&allowRail&&groundKm<1700){opts.push({mode,price:round5(16+groundKm*(sameUK?.11:0.072)+(crossUK?70:0)),hours:Math.round(railHours*10)/10,nights:Math.max(0,Math.floor(railHours/24)),source:'rail',kind:'model',reservation:crossUK?35:10});}
  if((mode==='bus'||mode==='nightbus')&&allowBus&&groundKm<1750&&(mode==='bus'||(busHours>=6&&busHours<=21))){opts.push({mode,price:round5(13+groundKm*.058+(crossUK?30:0)+(nightMode?5:0)),hours:Math.round(busHours*10)/10,nights:nightMode?1:Math.floor(busHours/24),source:'flix',kind:'model',reservation:0});}
  // Não inferir comboios cama só a partir da distância.
 }
 const provisional=opts.find(o=>o.mode==='flight')||opts[0];opts.push({mode:'manual',price:provisional?.price??100,hours:provisional?.hours??6,nights:0,source:null,kind:'manual',reservation:0});
 return opts;
}
function autoOption(opts,s){
 let candidates=opts.filter(o=>o.mode!=='manual'&&(s.allowNight||!o.mode.startsWith('night')));
 if(!candidates.length)return opts.find(o=>o.mode==='manual');
 const flightExtra=s.bag+s.airport;
 const score=o=>{
  const door=o.hours+(o.mode==='flight'?3.2:0.5),spend=o.price+(o.mode==='flight'?flightExtra:0);
  const overnight=o.nights>0;
  if(s.preference==='fast')return door*15+spend/5;
  if(s.preference==='cheap')return spend-(overnight?20:0)+door;
  let nonDirect=o.kind==='model'?12:0;
  return spend+door*(overnight?3.5:9)+nonDirect+(door>16?35:0)+(o.mode==='flight'?12:0);
 };
 return candidates.sort((a,b)=>score(a)-score(b))[0];
}
function buildLeg(a,b,from,to,s){
 const k=key(from,to),edit=s.legs[k]||{},opts=optionsFor(a,b,s),chosen=opts.find(o=>o.mode===edit.mode)||autoOption(opts,s);
 const price=edit.price??chosen.price,hours=edit.hours??chosen.hours,nights=edit.nights??chosen.nights,extra=chosen.mode==='flight'?s.bag+s.airport:0;
 return {...chosen,key:k,a,b,opts,requested:edit.mode||'auto',invalid:!!edit.mode&&edit.mode!=='auto'&&!opts.some(o=>o.mode===edit.mode),price,hours,nights,extra,total:price+extra,reservation:edit.reservation??chosen.reservation,customPrice:edit.price!=null,edit};
}
export function addDays(date,n){const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function compute(s){
 const cities=citiesFor(s),stops=s.stops.map(x=>({...x,c:{...cities[x.city],...s.rates[x.city]}}));
 const legs=[],visits=[],categories={transport:0,baggage:0,hostel:0,food:0,local:0,activity:0,night:0,other:0};
 let low=0,high=0,offset=0;
 const sum=(k,v,l=1,h=1)=>{categories[k]+=v;low+=v*l;high+=v*h;};
 function push(a,b,from,to){
  const leg=buildLeg(a,b,from,to,s);leg.depart=addDays(s.date,offset);offset+=leg.nights;leg.arrive=addDays(s.date,offset);legs.push(leg);
  sum('transport',leg.price,leg.customPrice?1:leg.kind==='reference'?.75:.60,leg.customPrice?1:leg.kind==='reference'?1.45:1.75);
  sum('baggage',leg.extra,.9,1.25);
  return leg;
 }
 for(let i=0;i<stops.length;i++){
  const t=stops[i],first=i===0,prev=first?cities[s.origin]:stops[i-1].c;
  const incoming=push(prev,t.c,first?'start':stops[i-1].id,t.id);
  if(first&&incoming.nights>0)sum('food',incoming.nights*t.c.food,.8,1.25);
  const arrive=addDays(s.date,offset);
  offset+=t.nights;
  const leave=addDays(s.date,offset),last=i===stops.length-1;
  let outgoing=null;
  if(!last||s.roundTrip){
   const next=last?cities[s.origin]:stops[i+1].c;
   outgoing=buildLeg(t.c,next,t.id,last?'end':stops[i+1].id,s);
  }
  const meals=t.nights+(outgoing?.nights||0)+(last?1:0),localDays=t.nights+(last?1:0),outings=t.outings??(t.nights>=2?Math.max(1,Math.floor(t.nights/3)):0);
  const stayStale=t.stayPrice!=null&&Boolean(t.stayName||t.stayQuote)&&(!t.stayQuote||t.stayQuote.checkin!==arrive||t.stayQuote.checkout!==leave||t.stayQuote.people!==s.people);
   const stayPrice=stayStale?null:t.stayPrice;
   const stayOptions=stayEstimatesFor(t.c),stayRate=stayPrice??stayOptions[t.stayType]??t.c.hostel;
  const breakdown={hostel:t.nights*stayRate,food:meals*t.c.food,local:localDays*t.c.local,activity:t.nights*t.c.activity,night:outings*t.c.night};
  sum('hostel',breakdown.hostel,stayPrice!=null?.95:.72,stayPrice!=null?1.08:1.45);sum('food',breakdown.food,.8,1.25);sum('local',breakdown.local,.85,1.25);sum('activity',breakdown.activity,.65,1.4);sum('night',breakdown.night,.7,1.4);
  visits.push({...t,stayPrice,stayStale,arrive,leave,meals,localDays,outings,stayOptions,stayRate,breakdown,total:Object.values(breakdown).reduce((a,b)=>a+b,0)});
 }
 if(stops.length&&s.roundTrip)push(stops.at(-1).c,cities[s.origin],stops.at(-1).id,'end');
 const visitingUK=stops.some(t=>t.c.zone==='uk');
 if(stops.length)sum('other',s.insurance+s.misc+(visitingUK?s.eta:0),1,1);
 const days=stops.length?offset+1:0,hotelNights=stops.reduce((a,t)=>a+t.nights,0),transitNights=legs.reduce((a,l)=>a+l.nights,0);
 const total=Object.values(categories).reduce((a,b)=>a+b,0),factor=1+s.margin/100;
 const railLegs=legs.filter(l=>['rail','nightrail'].includes(l.mode)),trainDays=new Set(railLegs.map(l=>l.depart)).size;
 const standalone=railLegs.reduce((a,l)=>a+l.price,0),reservations=railLegs.reduce((a,l)=>a+l.reservation,0);
 const passPrice=PASS_PRICES.find(p=>p[0]>=trainDays);
 const pass=railLegs.length&&passPrice&&days<=60?{days:trainDays,validDays:passPrice[0],pass:passPrice[1],res:reservations,standalone,total:passPrice[1]+reservations,difference:passPrice[1]+reservations-standalone}:null;
 return {cities,stops:visits,legs,categories,days,hotelNights,transitNights,total,withMargin:total*factor,low:low*factor,high:high*factor,group:total*factor*s.people,end:days?addDays(s.date,offset):s.date,hours:legs.reduce((x,l)=>x+l.hours+(l.mode==='flight'?3:0),0),visitingUK,pass,routeWarnings:legs.filter(l=>l.kind==='model'||l.kind==='manual'||l.invalid||l.hours>24).length};
}
export function moveStop(s,id,direction){const i=s.stops.findIndex(x=>x.id===id),j=i+direction;if(i<0||j<0||j>=s.stops.length)return false;[s.stops[i],s.stops[j]]=[s.stops[j],s.stops[i]];return true;}
export function encodePlan(s){const bytes=new TextEncoder().encode(JSON.stringify(s));let out='';for(const b of bytes)out+=String.fromCharCode(b);return btoa(out).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'');}
export function decodePlan(v){if(v.length>160000)throw Error('Plano demasiado grande');const raw=atob(v.replace(/-/g,'+').replace(/_/g,'/'));return normalize(JSON.parse(new TextDecoder().decode(Uint8Array.from(raw,x=>x.charCodeAt(0)))));}

