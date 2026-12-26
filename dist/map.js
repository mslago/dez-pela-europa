import {loadGoogleMaps,GoogleRouteMap} from './google-map.js';
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const world=256;
export const MIN_ZOOM=1,MAX_ZOOM=18;
export const zoomAt=(center,zoom,next,offset=[0,0])=>{const z=clamp(next,MIN_ZOOM,MAX_ZOOM),factor=2**(z-zoom);return {zoom:z,center:center.map((v,i)=>(v+offset[i])*factor-offset[i])};};
export const VECTOR_STYLES={light:'https://tiles.openfreemap.org/styles/positron',dark:'https://tiles.openfreemap.org/styles/dark'};
const MAPLIBRE_URL='https://unpkg.com/maplibre-gl@6.23.1/dist/maplibre-gl';
const providerLinks='<a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>';
const osmLink='<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';
// MapLibre uses 512 px tiles; the itinerary overlay uses 256 px XYZ tiles.
export const vectorCamera=(center,z)=>{
 const extent=world*2**z;
 return {center:[center[0]/extent*360-180,Math.atan(Math.sinh(Math.PI*(1-2*center[1]/extent)))*180/Math.PI],zoom:z-1};
};
// A successful style load alone is not evidence that the map drew anything.
// A tiny pixel sample also catches blank/transparent WebGL buffers.
export function hasMapPixels(data){
 let minR=255,minG=255,minB=255,maxR=0,maxG=0,maxB=0,opaque=0;
 for(let i=0;i<data.length;i+=4){
  if(data[i+3]<200)continue;
  opaque++;
  minR=Math.min(minR,data[i]);maxR=Math.max(maxR,data[i]);
  minG=Math.min(minG,data[i+1]);maxG=Math.max(maxG,data[i+1]);
  minB=Math.min(minB,data[i+2]);maxB=Math.max(maxB,data[i+2]);
 }
 return opaque>=data.length/4*.8&&Math.max(maxR-minR,maxG-minG,maxB-minB)>5;
}
const point=(c,z)=>{let lat=clamp(c.lat,-85.05,85.05)*Math.PI/180,n=world*2**z;return [(c.lon+180)/360*n,(1-Math.log(Math.tan(lat)+1/Math.cos(lat))/Math.PI)/2*n];};
const COLORS={flight:'#2563eb',rail:'#0f766e',bus:'#c26a0c',nightbus:'#6d44b8',nightrail:'#6d44b8',manual:'#64748b'};
const DARK_COLORS={flight:'#60a5fa',rail:'#2dd4bf',bus:'#fbbf24',nightbus:'#c084fc',nightrail:'#c084fc',manual:'#94a3b8'};

const FIT_SVG='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
const PLUS_SVG='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>';
const MINUS_SVG='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/></svg>';

export class RouteMap{
 constructor(root,onStop,onHover){
  this.root=root;this.onStop=onStop;this.onHover=onHover||null;this.zoom=3;this.center=[0,0];this.signature='';this.drag=null;this.markers=[];this.tiles=new Map();this.hoverId=null;this.canvasHover=null;
  root.innerHTML='<div class="map-grid"></div><div class="tiles" aria-hidden="true"></div><div class="vector-map" aria-hidden="true"></div><div class="google-map" aria-label="Google Maps"></div><canvas aria-hidden="true"></canvas><div class="map-ctl"><button type="button" aria-label="Aproximar mapa" title="Aproximar" data-map="in">'+PLUS_SVG+'</button><button type="button" aria-label="Afastar mapa" title="Afastar" data-map="out">'+MINUS_SVG+'</button><button type="button" aria-label="Ajustar ao percurso" title="Ajustar ao percurso" data-map="fit">'+FIT_SVG+'</button></div><button type="button" class="map-base-toggle" aria-label="Alternar estilo do mapa" aria-pressed="false" title="Alternar entre mapa vetorial e clássico">Vetorial</button><div class="map-status"></div><div class="map-attribution">'+osmLink+'</div>';
  this.canvas=root.querySelector('canvas');this.tileRoot=root.querySelector('.tiles');this.status=root.querySelector('.map-status');this.vectorRoot=root.querySelector('.vector-map');this.attribution=root.querySelector('.map-attribution');this.googleRoot=root.querySelector('.google-map');this.googleKey='';this.googleReady=false;this.googleAttempted=false;this.googleGeneration=0;this.google=null;this.googleFailed=false;this.googleMode=false;this.pointers=new Map();this.wheelDelta=0;this.needsFit=true;
  this.vectorReady=false;this.vectorAttempted=false;this.vectorGeneration=0;this.basePref='';this.classicMode=false;try{this.basePref=localStorage.getItem('dez-europa-map-base')||'';this.classicMode=this.basePref==='classic';}catch{};this.theme=document.documentElement.dataset.theme==='dark'?'dark':'light';
  this.baseToggle=root.querySelector('.map-base-toggle');this.baseToggle.onclick=()=>this.toggleBase();this.updateBaseToggle();
  root.querySelectorAll('[data-map]').forEach(b=>b.onclick=()=>b.dataset.map==='fit'?this.fit():this.changeZoom(b.dataset.map==='in'?1:-1));
  const hitMarker=e=>{const xy=this.canvas.getBoundingClientRect(),x=e.clientX-xy.left,y=e.clientY-xy.top;return this.markers.find(m=>m.id&&Math.hypot(m.x-x,m.y-y)<18)||null;};
  this.canvas.addEventListener('pointerdown',e=>{
   this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});this.canvas.setPointerCapture(e.pointerId);
   if(this.pointers.size===2){this.pinch={distance:this.pinchDistance()};this.drag=null;this.canvasHover=null;return;}
   if(this.pointers.size===1)this.drag={x:e.clientX,y:e.clientY,center:[...this.center],moved:false};
  });
  this.canvas.addEventListener('pointermove',e=>{
   if(this.pointers.has(e.pointerId))this.pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
   if(this.pinch&&this.pointers.size===2){
    const dist=this.pinchDistance(),ratio=dist/Math.max(1,this.pinch.distance);
    if(ratio>1.45||ratio<.69){const points=[...this.pointers.values()],x=(points[0].x+points[1].x)/2,y=(points[0].y+points[1].y)/2;this.changeZoom(ratio>1?1:-1,x,y);this.pinch.distance=dist;}
    return;
   }
   if(this.drag){
    const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;
    if(Math.abs(dx)+Math.abs(dy)>5)this.drag.moved=true;
    if(this.drag.moved){this.center=[this.drag.center[0]-dx,this.drag.center[1]-dy];this.paint()}
    return;
   }
   if(this.pointers.size)return;
   const hit=hitMarker(e),next=hit?.id||null;
   this.canvas.style.cursor=next?'pointer':'';
   if(next!==this.canvasHover){this.canvasHover=next;this.hoverId=next;this.paint();this.onHover?.(next);}
  });
  this.canvas.addEventListener('pointerleave',()=>{
   if(this.canvasHover){this.canvasHover=null;this.hoverId=null;this.canvas.style.cursor='';this.paint();this.onHover?.(null);}
  });
  const endPointer=(e,cancelled=false)=>{
   const pinched=!!this.pinch;this.pointers.delete(e.pointerId);
   if(!cancelled&&!pinched&&this.drag&&!this.drag.moved){const m=hitMarker(e);if(m)this.onStop(m.id);}
   this.drag=null;if(!this.pointers.size)this.pinch=null;
  };
  this.canvas.addEventListener('pointerup',e=>endPointer(e));
  this.canvas.addEventListener('pointercancel',e=>endPointer(e,true));
  this.canvas.addEventListener('lostpointercapture',e=>{if(this.pointers.has(e.pointerId))endPointer(e,true);});
  this.canvas.addEventListener('wheel',e=>{
   e.preventDefault();const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?100:1);
   this.wheelDelta+=delta;const threshold=e.ctrlKey?20:55;
   if(Math.abs(this.wheelDelta)>=threshold){this.changeZoom(this.wheelDelta<0?1:-1,e.clientX,e.clientY);this.wheelDelta=0;}
  },{passive:false});
  this.canvas.addEventListener('dblclick',e=>{e.preventDefault();this.changeZoom(1,e.clientX,e.clientY);});
  new ResizeObserver(()=>{if(this.model){if(this.needsFit)this.fit();else this.paint();}}).observe(root);
 }
 pinchDistance(){const [a,b]=this.pointers.values();return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;}
 setHover(id){
  const next=id||null;
  if(this.hoverId===next)return;
  this.hoverId=next;
  this.paint();
 }
 set(model,state){
  this.model=model;this.state=state;
  this.origin=model.cities[state.origin];
  let sig=[state.origin,state.roundTrip,...model.stops.map(x=>x.city),...model.stops.map(x=>[x.c.lat,x.c.lon])].join('|');
  if(this.signature!==sig){this.signature=sig;this.needsFit=true;this.fit()}else this.paint();
 }
 coords(){return [this.origin,...(this.model?.stops??[]).map(t=>t.c)].filter(c=>c&&c.lat!=null&&c.lon!=null);}
 fit(){
  if(!this.model)return;const coords=this.coords(),w=this.root.clientWidth,h=this.root.clientHeight;if(!w||!h){this.needsFit=true;return;}this.needsFit=false;
  if(!coords.length){this.zoom=3;this.center=point({lat:47,lon:12},3);this.paint();return}
  let bounds=z=>{let p=coords.map(c=>point(c,z));return [Math.min(...p.map(a=>a[0])),Math.max(...p.map(a=>a[0])),Math.min(...p.map(a=>a[1])),Math.max(...p.map(a=>a[1]))];};
  let z=8;while(z>1){let [l,r,t,b]=bounds(z);if(r-l<w-120&&b-t<h-84)break;z--;}
  this.zoom=z;let [l,r,t,b]=bounds(z);this.center=[(l+r)/2,(t+b)/2];this.paint();
 }
 updateBaseToggle(){
  if(this.googleMode){this.baseToggle.textContent='Base: Google Maps';this.baseToggle.title='Mudar para OpenFreeMap ou OpenStreetMap';this.baseToggle.setAttribute('aria-pressed','true');return;}
  this.baseToggle.textContent=this.classicMode?'Base: Clássica':'Base: Vetorial';
  this.baseToggle.setAttribute('aria-pressed',String(this.classicMode));
  this.baseToggle.title=this.classicMode?'Mudar para mapa vetorial moderno':'Mudar para mapa clássico (OpenStreetMap)';
 }
 toggleBase(){
  if(this.googleKey&&!this.googleFailed){
   if(this.googleMode){this.googleMode=false;this.classicMode=false;this.resetGoogle();}
   else if(!this.classicMode){this.classicMode=true;}
   else{this.classicMode=false;this.googleMode=true;}
  }else this.classicMode=!this.classicMode;
  this.basePref=this.googleMode?'google':this.classicMode?'classic':'vector';try{localStorage.setItem('dez-europa-map-base',this.basePref)}catch{}
  this.updateBaseToggle();this.resetVector();this.paint();
 }
 setTheme(theme){
  const next=theme==='dark'?'dark':'light';if(this.theme===next)return;
  this.theme=next;this.resetVector();this.paint();
 }
 resetVector(){
  this.vectorGeneration++;clearTimeout(this.vectorTimer);
  if(this.vector){this.vector.remove();this.vector=null;}
  this.vectorAttempted=false;this.vectorSize=null;this.vectorCameraKey=null;
  this.showVector(false);
 }
 async initVector(){
  if(this.vectorAttempted)return;
  this.vectorAttempted=true;
  const generation=++this.vectorGeneration;
  const active=()=>generation===this.vectorGeneration;
  if(!this.vectorCss){
   const css=document.createElement('link');css.rel='stylesheet';css.href=MAPLIBRE_URL+'.css';document.head.append(css);this.vectorCss=true;
  }
  const fallback=()=>{
   if(!active())return;
   this.vectorGeneration++;clearTimeout(this.vectorTimer);
   if(this.vector){this.vector.remove();this.vector=null;}
   this.showVector(false);
   this.paint();
  };
  this.vectorTimer=setTimeout(fallback,14000);
  try{
   const {Map:VectorMap}=await import(MAPLIBRE_URL+'.mjs');
   if(!active())return;
   this.vector=new VectorMap({container:this.vectorRoot,style:VECTOR_STYLES[this.theme],...vectorCamera(this.center,this.zoom),interactive:false,attributionControl:false,renderWorldCopies:true,bearing:0,pitch:0,fadeDuration:0,maxZoom:18});
   this.vector.on('error',()=>{if(active())this.showVector(false)});
   this.vector.on('render',()=>{
    if(!active()||!this.vector)return;
    try{
     if(!this.vector.isStyleLoaded()||!this.vector.areTilesLoaded()){
      this.showVector(false);return;
     }
     const canvas=this.vector.getCanvas();
     if(!canvas.width||!canvas.height){this.showVector(false);return;}
     if(!this.probe){this.probe=document.createElement('canvas');this.probe.width=24;this.probe.height=16;}
     const ctx=this.probe.getContext('2d',{willReadFrequently:true});
     ctx.clearRect(0,0,24,16);
     ctx.drawImage(canvas,0,0,24,16);
     const pixels=ctx.getImageData(0,0,24,16).data;
     const valid=hasMapPixels(pixels)&&this.vector.queryRenderedFeatures().some(f=>!!f.source);
     if(valid)clearTimeout(this.vectorTimer);
     this.showVector(valid);
    }catch{this.showVector(false);}
   });
   this.vector.getCanvas().addEventListener('webglcontextlost',fallback,{once:true});
   this.syncVector();
  }catch{fallback();}
 }
 showVector(ready){
  if(this.vectorReady===ready)return;
  this.vectorReady=ready;this.vectorRoot.classList.toggle('ready',ready);
  this.attribution.innerHTML=ready?providerLinks:osmLink;
  this.updateStatus();
 }
 syncVector(){
  if(!this.vector)return;
  const w=this.root.clientWidth,h=this.root.clientHeight,size=w+'x'+h;
  if(this.vectorSize!==size){this.showVector(false);this.vectorSize=size;this.vector.resize();}
  const key=this.center.join(',')+':'+this.zoom;
  if(key!==this.vectorCameraKey){this.showVector(false);this.vectorCameraKey=key;this.vector.jumpTo(vectorCamera(this.center,this.zoom));}
 }
 configureGoogle(key){
  key=typeof key==='string'?key.trim():'';if(key===this.googleKey)return;
  this.resetGoogle();this.googleKey=key;this.googleFailed=false;this.googleMode=!!key&&this.basePref!=='classic'&&this.basePref!=='vector';
  this.updateBaseToggle();this.paint();
 }
 resetGoogle(){
  this.googleGeneration++;clearTimeout(this.googleTimer);this.google?.destroy();this.google=null;this.googleAttempted=false;this.googleReady=false;this.googleCameraKey=null;this.root.classList.remove('google-ready');this.googleRoot.replaceChildren();
 }
 async initGoogle(){
  if(!this.googleKey||this.googleAttempted)return;
  this.googleAttempted=true;const generation=++this.googleGeneration;
  const active=()=>generation===this.googleGeneration;
  const fallback=()=>{if(!active())return;this.resetGoogle();this.googleFailed=true;this.googleMode=false;this.updateBaseToggle();this.paint();};
  this.googleTimer=setTimeout(fallback,26000);
  try{
   const sdk=await loadGoogleMaps(this.googleKey,fallback);if(!active())return;
   this.google=new GoogleRouteMap(this.googleRoot,sdk,vectorCamera(this.center,this.zoom),{
    onCamera:(c,z)=>{if(!active()||!this.googleReady||!Number.isFinite(z))return;this.zoom=clamp(Math.round(z),MIN_ZOOM,MAX_ZOOM);this.center=point(c,this.zoom);this.googleCameraKey=this.center.join(',')+':'+this.zoom;},
    onReady:()=>{if(!active())return;clearTimeout(this.googleTimer);if(!this.googleReady){this.googleReady=true;this.root.classList.add('google-ready');this.resetVector();for(const tile of this.tiles.values())tile.remove();this.tiles.clear();}this.paint();},
    onStop:id=>this.onStop(id),
    onHover:id=>{this.hoverId=id;this.paint();this.onHover?.(id);}
   });
   this.syncGoogle();
  }catch{fallback();}
 }
 syncGoogle(){
  if(!this.google)return;
  const key=this.center.join(',')+':'+this.zoom;
  if(key!==this.googleCameraKey){this.googleCameraKey=key;const camera=vectorCamera(this.center,this.zoom);this.google.camera(camera.center,this.zoom);}
  this.google.set(this.model,this.origin,this.hoverId);
 }
 changeZoom(v,x,y){
  const r=this.root.getBoundingClientRect(),offset=x==null?[0,0]:[x-r.left-r.width/2,y-r.top-r.height/2];
  const next=zoomAt(this.center,this.zoom,this.zoom+v,offset);this.center=next.center;this.zoom=next.zoom;this.paint();
 }
 paint(){
  if(!this.model)return;const w=this.root.clientWidth,h=this.root.clientHeight;if(!w||!h)return;
  const n=2**this.zoom,extent=world*n;
  this.center[0]=clamp(this.center[0],0,extent);this.center[1]=clamp(this.center[1],0,extent);
  const x0=this.center[0]-w/2,y0=this.center[1]-h/2;
  if(this.googleMode&&!this.googleAttempted)this.initGoogle();
  if(this.googleMode){this.syncGoogle();if(this.googleReady){this.updateStatus();return;}}
  if(!this.classicMode&&!this.vectorAttempted)this.initVector();
  this.syncVector();
  const visible=new Set();
  for(let ix=Math.floor(x0/world);ix<=Math.floor((x0+w)/world);ix++)for(let iy=Math.floor(y0/world);iy<=Math.floor((y0+h)/world);iy++){
   if(iy<0||iy>=n)continue;
   const xx=((ix%n)+n)%n,key=this.zoom+'/'+ix+'/'+iy;visible.add(key);
   let im=this.tiles.get(key);
   if(!im){im=document.createElement('img');im.alt='';im.width=256;im.height=256;im.draggable=false;im.addEventListener('error',()=>{im.classList.add('tile-error');this.updateStatus()},{once:true});im.addEventListener('load',()=>{im.dataset.ready='true';this.updateStatus()},{once:true});im.src='https://tile.openstreetmap.org/'+this.zoom+'/'+xx+'/'+iy+'.png';this.tileRoot.append(im);this.tiles.set(key,im);}
   im.style.left=(ix*world-x0)+'px';im.style.top=(iy*world-y0)+'px';
  }
  for(const [k,im] of this.tiles)if(!visible.has(k)){im.remove();this.tiles.delete(k)}
  const dpr=Math.min(devicePixelRatio||1,2),canvas=this.canvas;
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);canvas.style.width=w+'px';canvas.style.height=h+'px';
  const dark=this.theme==='dark',palette=dark?DARK_COLORS:COLORS;
  const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);ctx.clearRect(0,0,w,h);
  const xy=c=>{let p=point(c,this.zoom);return [p[0]-x0,p[1]-y0];};
  const known=c=>c&&c.lat!=null&&c.lon!=null;
  const hovered=this.hoverId;
  for(const leg of this.model.legs){
   if(!known(leg.a)||!known(leg.b)||leg.a.id===leg.b.id)continue;
   const [fromKey,toKey]=leg.key.split('>');
   const isConnected=hovered&&(fromKey===hovered||toKey===hovered);
   const [ax,ay]=xy(leg.a),[bx,by]=xy(leg.b),dist=Math.hypot(bx-ax,by-ay);
   const cx=(ax+bx)/2,cy=(ay+by)/2;
   const curve=leg.mode==='flight'?Math.min(dist*.16,38):0;
   const qx=cx-(by-ay)/Math.max(dist,1)*curve,qy=cy+(bx-ax)/Math.max(dist,1)*curve;
   const strokeColor=palette[leg.mode]||palette.manual;
   ctx.save();
   ctx.globalAlpha=hovered?(isConnected?1:0.3):1;
   ctx.lineCap='round';ctx.lineJoin='round';
   const path=()=>{ctx.beginPath();ctx.moveTo(ax,ay);if(curve)ctx.quadraticCurveTo(qx,qy,bx,by);else ctx.lineTo(bx,by)};
   path();ctx.setLineDash([]);ctx.strokeStyle=dark?'rgba(11,17,23,.88)':'rgba(255,255,255,.92)';ctx.lineWidth=isConnected?7:5.5;ctx.stroke();
   path();ctx.strokeStyle=strokeColor;ctx.lineWidth=isConnected?3.5:2.7;ctx.setLineDash(leg.mode==='rail'?[]:leg.mode==='flight'?[6,5]:[3,4]);ctx.stroke();ctx.setLineDash([]);
   // Directional midpoint chevron when points are far enough apart
   if(dist>52){
    const mx=curve?0.25*ax+0.5*qx+0.25*bx:cx;
    const my=curve?0.25*ay+0.5*qy+0.25*by:cy;
    const angle=Math.atan2(by-ay,bx-ax);
    ctx.translate(mx,my);ctx.rotate(angle);
    ctx.beginPath();ctx.moveTo(-4,-4);ctx.lineTo(3,0);ctx.lineTo(-4,4);
    ctx.strokeStyle=dark?'#0b1117':'#ffffff';ctx.lineWidth=3.6;ctx.stroke();
    ctx.strokeStyle=strokeColor;ctx.lineWidth=2;ctx.stroke();
   }
   ctx.restore();
  }
  const pts=[];
  if(known(this.origin))pts.push({c:this.origin,label:'Partida',num:'⌂',id:null});
  this.model.stops.forEach((s,i)=>{if(known(s.c))pts.push({c:s.c,label:s.c.name,num:String(i+1),id:s.id});});
  this.markers=[];const labels=[];
  for(const p of pts){const [x,y]=xy(p.c);if(x<-12||y<-12||x>w+12||y>h+12)continue;this.markers.push({...p,x,y});}
  // Labels with collision avoidance; hovered marker gets priority
  const orderedLabels=[...this.markers].sort((a,b)=>(b.id===hovered?1:0)-(a.id===hovered?1:0));
  ctx.font='700 12px "Plus Jakarta Sans",system-ui,sans-serif';ctx.textBaseline='middle';
  for(const p of orderedLabels){
   const isHov=p.id&&p.id===hovered;
   const label=p.id?p.label:this.origin.name,width=ctx.measureText(label).width+16;
   const candidates=[[p.x+14,p.y-26],[p.x+14,p.y+10],[p.x-width-14,p.y-26],[p.x-width-14,p.y+10]];
   let pos=candidates.find(([x,y])=>x>=4&&y>=4&&x+width<=w-4&&y+23<=h-4&&!labels.some(r=>x<r.x+r.w&&x+width>r.x&&y<r.y+r.h&&y+23>r.y)&&!this.markers.some(q=>q!==p&&q.x>=x-6&&q.x<=x+width+6&&q.y>=y-6&&q.y<=y+29));
   if(pos||isHov){
    const [x,y]=pos||[clamp(p.x+14,4,w-width-4),clamp(p.y-26,4,h-27)];
    labels.push({x,y,w:width,h:23});
    ctx.save();
    ctx.shadowColor=dark?'rgba(0,0,0,.45)':'rgba(20,33,45,.14)';
    ctx.shadowBlur=8;ctx.shadowOffsetY=2;
    ctx.fillStyle=isHov?(dark?'#ff7e55':'#d8552b'):(dark?'rgba(19,29,39,.94)':'rgba(255,255,255,.96)');
    ctx.beginPath();ctx.roundRect(x,y,width,23,7);ctx.fill();
    ctx.restore();
    ctx.strokeStyle=isHov?(dark?'#ff9d7a':'#bc431d'):(dark?'#334555':'#ddd5c7');
    ctx.lineWidth=1;ctx.stroke();
    ctx.fillStyle=isHov?(dark?'#1c0b05':'#fff'):(dark?'#f2efe9':'#14212d');
    ctx.fillText(label,x+8,y+11.5);
   }
  }
  for(const p of this.markers){
   const isHov=p.id&&p.id===hovered;
   if(isHov){
    ctx.beginPath();ctx.arc(p.x,p.y,21,0,Math.PI*2);
    ctx.fillStyle=dark?'rgba(255,126,85,.28)':'rgba(216,85,43,.22)';ctx.fill();
   }
   ctx.save();
   ctx.shadowColor=dark?'rgba(0,0,0,.5)':'rgba(20,33,45,.22)';
   ctx.shadowBlur=6;ctx.shadowOffsetY=2;
   ctx.beginPath();ctx.arc(p.x,p.y,isHov?13.5:11.5,0,Math.PI*2);
   ctx.fillStyle=isHov?(dark?'#ff7e55':'#d8552b'):p.id?(dark?'#203446':'#14212d'):(dark?'#4fd1c5':'#0f766e');
   ctx.fill();
   ctx.restore();
   ctx.strokeStyle=dark?'#0b1117':'#fff';ctx.lineWidth=isHov?2.5:2;ctx.stroke();
   ctx.font='800 '+(isHov?'12':'11')+'px "Plus Jakarta Sans",system-ui,sans-serif';
   ctx.textAlign='center';ctx.textBaseline='middle';
   ctx.fillStyle=isHov?(dark?'#1c0b05':'#fff'):p.id?'#fff':(dark?'#072622':'#fff');
   ctx.fillText(p.num,p.x,p.y+.5);ctx.textAlign='left';
  }
  this.updateStatus();
 }
 updateStatus(){
  if(!this.model)return;
  const missing=this.model.stops.filter(s=>s.c.lat==null||s.c.lon==null).length;
  const tiles=[...this.tiles.values()];
  const noMap=!this.googleReady&&!this.vectorReady&&tiles.length>0&&tiles.every(im=>im.classList.contains('tile-error'));
  this.status.textContent=[this.googleFailed?'Google Maps indisponível · base alternativa':null,noMap?'Base cartográfica indisponível · vista esquemática':null,missing?missing+' destino(s) sem coordenadas':null].filter(Boolean).join(' · ');
 }
}
export const MAP_COLORS=COLORS;

