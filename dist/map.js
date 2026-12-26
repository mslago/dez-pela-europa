const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
const world=256;
export const VECTOR_STYLES={light:'https://tiles.openfreemap.org/styles/positron',dark:'https://tiles.openfreemap.org/styles/dark'};
const MAPLIBRE_URL='https://unpkg.com/maplibre-gl@6.23.1/dist/maplibre-gl';
const providerLinks='<a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>';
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
const COLORS={flight:'#367fbb',rail:'#177e75',bus:'#b96826',nightbus:'#8659ae',nightrail:'#8659ae',manual:'#728197'};
const DARK_COLORS={flight:'#7bc6ff',rail:'#6edfc5',bus:'#fbb76b',nightbus:'#c7a2ff',nightrail:'#c7a2ff',manual:'#a9bacb'};
export class RouteMap{
 constructor(root,onStop){
  this.root=root;this.onStop=onStop;this.zoom=3;this.center=[0,0];this.signature='';this.drag=null;this.markers=[];this.tiles=new Map();
  root.innerHTML='<div class="map-grid"></div><div class="tiles" aria-hidden="true"></div><div class="vector-map" aria-hidden="true"></div><canvas aria-hidden="true"></canvas><div class="map-ctl"><button type="button" aria-label="Aproximar mapa" data-map="in">+</button><button type="button" aria-label="Afastar mapa" data-map="out">−</button><button type="button" aria-label="Ajustar ao percurso" data-map="fit">⤢</button></div><button type="button" class="map-base-toggle" aria-label="Forçar mapa clássico" aria-pressed="false" title="Alternar para o mapa clássico">Mapa auto</button><div class="map-status"></div><div class="map-attribution">'+osmLink+'</div>';
  this.canvas=root.querySelector('canvas');this.tileRoot=root.querySelector('.tiles');this.status=root.querySelector('.map-status');this.vectorRoot=root.querySelector('.vector-map');this.attribution=root.querySelector('.map-attribution');
  this.vectorReady=false;this.vectorAttempted=false;this.vectorGeneration=0;this.classicMode=false;try{this.classicMode=localStorage.getItem('dez-europa-map-base')==='classic'}catch{};this.theme=document.documentElement.dataset.theme==='dark'?'dark':'light';
  this.baseToggle=root.querySelector('.map-base-toggle');this.baseToggle.onclick=()=>this.toggleBase();this.updateBaseToggle();
  root.querySelectorAll('[data-map]').forEach(b=>b.onclick=()=>b.dataset.map==='fit'?this.fit():this.changeZoom(b.dataset.map==='in'?1:-1));
  this.canvas.addEventListener('pointerdown',e=>{this.drag={x:e.clientX,y:e.clientY,center:[...this.center],moved:false};this.canvas.setPointerCapture(e.pointerId)});
  this.canvas.addEventListener('pointermove',e=>{if(!this.drag)return;const dx=e.clientX-this.drag.x,dy=e.clientY-this.drag.y;if(Math.abs(dx)+Math.abs(dy)>5)this.drag.moved=true;if(this.drag.moved){this.center=[this.drag.center[0]-dx,this.drag.center[1]-dy];this.paint()}});
  this.canvas.addEventListener('pointerup',e=>{if(!this.drag)return;if(!this.drag.moved){const xy=this.canvas.getBoundingClientRect(),x=e.clientX-xy.left,y=e.clientY-xy.top;let m=this.markers.find(m=>m.id&&Math.hypot(m.x-x,m.y-y)<18);if(m)this.onStop(m.id)}this.drag=null});
  this.canvas.addEventListener('pointercancel',()=>this.drag=null);
  new ResizeObserver(()=>{if(this.model)this.fit()}).observe(root);
 }
 set(model,state){
  this.model=model;this.state=state;
  this.origin=model.cities[state.origin];
  let sig=[state.origin,state.roundTrip,...model.stops.map(x=>x.city),...model.stops.map(x=>[x.c.lat,x.c.lon])].join('|');
  if(this.signature!==sig){this.signature=sig;this.fit()}else this.paint();
 }
 coords(){return [this.origin,...(this.model?.stops??[]).map(t=>t.c)].filter(c=>c&&c.lat!=null&&c.lon!=null);}
 fit(){
  if(!this.model)return;const coords=this.coords(),w=this.root.clientWidth,h=this.root.clientHeight;if(!w||!h)return;
  if(!coords.length){this.zoom=3;this.center=point({lat:47,lon:12},3);this.paint();return}
  let bounds=z=>{let p=coords.map(c=>point(c,z));return [Math.min(...p.map(a=>a[0])),Math.max(...p.map(a=>a[0])),Math.min(...p.map(a=>a[1])),Math.max(...p.map(a=>a[1]))];};
  let z=8;while(z>1){let [l,r,t,b]=bounds(z);if(r-l<w-115&&b-t<h-78)break;z--;}
  this.zoom=z;let [l,r,t,b]=bounds(z);this.center=[(l+r)/2,(t+b)/2];this.paint();
 }
 updateBaseToggle(){
  this.baseToggle.textContent=this.classicMode?'Mapa clássico':'Mapa auto';
  this.baseToggle.setAttribute('aria-pressed',String(this.classicMode));
  this.baseToggle.title=this.classicMode?'Ativar mapa moderno automático':'Forçar mapa clássico (sem WebGL)';
 }
 toggleBase(){
  this.classicMode=!this.classicMode;
  try{localStorage.setItem('dez-europa-map-base',this.classicMode?'classic':'auto')}catch{}
  this.updateBaseToggle();this.resetVector();this.paint();
 }
 setTheme(theme){
  const next=theme==='dark'?'dark':'light';if(this.theme===next)return;
  this.theme=next;this.resetVector();this.paint();
 }
 resetVector(){
  // Recreate only the base layer, not the itinerary or its camera.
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
   // Keep the raster layer underneath the vector layer, including while it
   // renders. Do not trust the load event or discard the working raster tiles.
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
     // Even a completely loaded style can be a featureless background.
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
 changeZoom(v){let z=clamp(this.zoom+v,1,9),scale=2**(z-this.zoom);this.center=this.center.map(x=>x*scale);this.zoom=z;this.paint();}
 paint(){
  if(!this.model)return;const w=this.root.clientWidth,h=this.root.clientHeight;if(!w||!h)return;
  const n=2**this.zoom,extent=world*n;
  this.center[0]=clamp(this.center[0],0,extent);this.center[1]=clamp(this.center[1],0,extent);
  const x0=this.center[0]-w/2,y0=this.center[1]-h/2;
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
  for(const leg of this.model.legs){
   if(!known(leg.a)||!known(leg.b)||leg.a.id===leg.b.id)continue;
   const [ax,ay]=xy(leg.a),[bx,by]=xy(leg.b),dist=Math.hypot(bx-ax,by-ay);
   const cx=(ax+bx)/2,cy=(ay+by)/2;
   ctx.lineCap='round';ctx.lineJoin='round';
   const path=()=>{ctx.beginPath();ctx.moveTo(ax,ay);if(leg.mode==='flight'){let k=Math.min(dist*.16,35);ctx.quadraticCurveTo(cx-(by-ay)/Math.max(dist,1)*k,cy+(bx-ax)/Math.max(dist,1)*k,bx,by)}else ctx.lineTo(bx,by)};
   path();ctx.setLineDash([]);ctx.strokeStyle=dark?'#101b25':'#ffffff';ctx.lineWidth=5.5;ctx.stroke();
   path();ctx.strokeStyle=palette[leg.mode]||palette.manual;ctx.lineWidth=2.8;ctx.setLineDash(leg.mode==='rail'?[]:leg.mode==='flight'?[6,5]:[3,4]);ctx.stroke();ctx.setLineDash([]);
  }
  const pts=[];
  if(known(this.origin))pts.push({c:this.origin,label:'Partida',num:'⌂',id:null});
  this.model.stops.forEach((s,i)=>{if(known(s.c))pts.push({c:s.c,label:s.c.name,num:String(i+1),id:s.id});});
  this.markers=[];const labels=[];
  for(const p of pts){const [x,y]=xy(p.c);if(x<-10||y<-10||x>w+10||y>h+10)continue;this.markers.push({...p,x,y});}
  // Draw labels around the route markers where there is room.
  ctx.font='600 12px system-ui';ctx.textBaseline='middle';
  for(const p of this.markers){
   const label=p.id?p.label:this.origin.name,width=ctx.measureText(label).width+14;
   const candidates=[[p.x+12,p.y-25],[p.x+12,p.y+9],[p.x-width-12,p.y-25],[p.x-width-12,p.y+9]];
   let pos=candidates.find(([x,y])=>x>=3&&y>=3&&x+width<=w-3&&y+22<=h-3&&!labels.some(r=>x<r.x+r.w&&x+width>r.x&&y<r.y+r.h&&y+22>r.y)&&!this.markers.some(q=>q!==p&&q.x>=x-6&&q.x<=x+width+6&&q.y>=y-6&&q.y<=y+28));
   if(pos){const [x,y]=pos;labels.push({x,y,w:width,h:22});ctx.fillStyle=dark?'rgba(26,42,53,.96)':'rgba(255,255,255,.94)';ctx.beginPath();ctx.roundRect(x,y,width,22,6);ctx.fill();ctx.strokeStyle=dark?'#526472':'#d5dedf';ctx.lineWidth=1;ctx.stroke();ctx.fillStyle=dark?'#edf6fa':'#15394b';ctx.fillText(label,x+7,y+11);}
  }
  for(const p of this.markers){
   ctx.beginPath();ctx.arc(p.x,p.y,11,0,Math.PI*2);ctx.fillStyle=dark?(p.id?'#1f626d':'#a75630'):(p.id?'#193f50':'#ad4b27');ctx.fill();ctx.strokeStyle=dark?'#b8e3e5':'#fff';ctx.lineWidth=2;ctx.stroke();
   ctx.font='bold 11px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.fillText(p.num,p.x,p.y+.5);ctx.textAlign='left';
  }
  this.updateStatus();
 }
 updateStatus(){
  if(!this.model)return;
  const missing=this.model.stops.filter(s=>s.c.lat==null||s.c.lon==null).length;
  const tiles=[...this.tiles.values()];
  const noMap=!this.vectorReady&&tiles.length>0&&tiles.every(im=>im.classList.contains('tile-error'));
  this.status.textContent=[noMap?'Base cartográfica indisponível · vista esquemática':null,missing?missing+' destino(s) sem coordenadas':null].filter(Boolean).join(' · ');
 }

}
export const MAP_COLORS=COLORS;
