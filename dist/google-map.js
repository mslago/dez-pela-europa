// Google Maps JavaScript API: client-side key, supplied by the authenticated server.
// No Google tile URLs, private keys or service credentials are stored in the repository.
let sdkPromise, sdkKey, authFailure;
export function loadGoogleMaps(key,onAuthFailure){
 authFailure=onAuthFailure;
 if(sdkPromise){
  if(key!==sdkKey)return Promise.reject(new Error('A chave mudou; recarrega a página.'));
  return sdkPromise;
 }
 sdkKey=key;
 sdkPromise=new Promise((resolve,reject)=>{
  let timer;
  const fail=()=>{clearTimeout(timer);reject(new Error('Google Maps indisponível'));authFailure?.();};
  window.gm_authFailure=fail;
  window.__dezGoogleMapsReady=async()=>{
   try{
    const [maps,core]=await Promise.all([google.maps.importLibrary('maps'),google.maps.importLibrary('core')]);
    clearTimeout(timer);
    delete window.__dezGoogleMapsReady;
    resolve({...maps,ColorScheme:core.ColorScheme});
   }catch{fail();}
  };
  const script=document.createElement('script');
  script.async=true;
  const url=new URL('https://maps.googleapis.com/maps/api/js');
  url.search=new URLSearchParams({key,v:'weekly',loading:'async',callback:'__dezGoogleMapsReady',language:'pt-PT',region:'PT'}).toString();
  script.src=url.toString();
  script.onerror=fail;
  timer=setTimeout(fail,20000);
  document.head.append(script);
 });
 return sdkPromise;
}
const color={flight:'#60a5fa',rail:'#2dd4bf',bus:'#fbbf24',nightbus:'#c084fc',nightrail:'#c084fc',manual:'#94a3b8'};
const known=c=>c&&Number.isFinite(c.lat)&&Number.isFinite(c.lon);
const ll=c=>({lat:c.lat,lng:c.lon});
export class GoogleRouteMap{
 constructor(root,sdk,camera,{onCamera,onReady,onStop,onHover}){
  this.root=root;this.sdk=sdk;this.onStop=onStop;this.onHover=onHover;this.lines=[];this.markers=[];this.signature='';
  const g=this.map=new sdk.Map(root,{center:{lat:camera.center[1],lng:camera.center[0]},zoom:camera.zoom+1,colorScheme:sdk.ColorScheme.DARK,mapTypeId:'roadmap',renderingType:'RASTER',isFractionalZoomEnabled:false,minZoom:1,maxZoom:18,gestureHandling:'greedy',disableDefaultUI:true,clickableIcons:false});
  this.listeners=[
   g.addListener('idle',()=>{const p=g.getCenter();if(p)onCamera({lat:p.lat(),lon:p.lng()},g.getZoom());}),
   g.addListener('tilesloaded',onReady)
  ];
 }
 camera(center,z){this.map.moveCamera({center:{lat:center[1],lng:center[0]},zoom:z});}
 set(model,origin,hover){
  const stops=model.stops.filter(s=>known(s.c));
  const signature=JSON.stringify([origin?.id,origin?.lat,origin?.lon,origin?.name,stops.map(s=>[s.id,s.c.lat,s.c.lon,s.c.name]),model.legs.map(l=>[l.key,l.mode,l.a?.lat,l.a?.lon,l.b?.lat,l.b?.lon])]);
  if(signature!==this.signature){
   this.signature=signature;this.clear();
   const g=this.sdk;
   for(const leg of model.legs){
    if(!known(leg.a)||!known(leg.b)||leg.a.id===leg.b.id)continue;
    const mode=leg.mode,stroke=color[mode]||color.manual;
    let path=[ll(leg.a),ll(leg.b)];
    if(mode==='flight'){
     const a=path[0],b=path[1],dx=b.lng-a.lng,dy=b.lat-a.lat,curve=Math.min(Math.hypot(dx,dy)*.12,2),angle=Math.atan2(dy,dx);
     const mid={lat:(a.lat+b.lat)/2+Math.cos(angle)*curve,lng:(a.lng+b.lng)/2-Math.sin(angle)*curve};
     path=Array.from({length:25},(_,i)=>{const t=i/24,u=1-t;return {lat:u*u*a.lat+2*u*t*mid.lat+t*t*b.lat,lng:u*u*a.lng+2*u*t*mid.lng+t*t*b.lng};});
    }
    const halo=new g.Polyline({map:this.map,path,strokeColor:'#111827',strokeOpacity:.9,strokeWeight:6,clickable:false,zIndex:1});
    const line=new g.Polyline({map:this.map,path,strokeColor:stroke,strokeOpacity:mode==='rail'?1:0,strokeWeight:3,clickable:false,zIndex:2,...(mode==='rail'?{}:{icons:[{icon:{path:'M 0,-1 0,1',strokeColor:stroke,strokeOpacity:1,strokeWeight:3,scale:2},offset:'0',repeat:mode==='flight'?'12px':'8px'}]})});
    this.lines.push({halo,line,mode,stroke,ids:leg.key.split('>')});
   }
   const owner=this;
   class Marker extends g.OverlayView{
    constructor(c,id,num){super();this.c=c;this.id=id;this.num=num;}
    onAdd(){
     const el=document.createElement(this.id?'button':'div');el.className='google-route-marker';
     if(this.id){el.type='button';el.setAttribute('aria-label','Ver '+this.c.name);el.addEventListener('click',()=>owner.onStop(this.id));el.addEventListener('mouseenter',()=>owner.onHover(this.id));el.addEventListener('mouseleave',()=>owner.onHover(null));}
     const n=document.createElement('span');n.className='google-route-number';n.textContent=this.num;
     const label=document.createElement('span');label.className='google-route-label';label.textContent=this.c.name;
     el.append(n,label);this.el=el;this.getPanes().overlayMouseTarget.append(el);
     if(this.id)g.OverlayView.preventMapHitsAndGesturesFrom(el);
    }
    draw(){const pixel=this.getProjection().fromLatLngToDivPixel(new google.maps.LatLng(ll(this.c)));if(pixel&&this.el){this.el.style.left=pixel.x+'px';this.el.style.top=pixel.y+'px';}}
    onRemove(){this.el?.remove();this.el=null;}
   }
   if(known(origin)){const m=new Marker(origin,null,'⌂');m.setMap(this.map);this.markers.push(m);}
   model.stops.forEach((s,i)=>{if(known(s.c)){const m=new Marker(s.c,s.id,String(i+1));m.setMap(this.map);this.markers.push(m);}});
  }
  for(const entry of this.lines){
   const active=!hover||entry.ids.includes(hover),alpha=active?1:.27;
   entry.halo.setOptions({strokeOpacity:alpha*.9});
   if(entry.mode==='rail')entry.line.setOptions({strokeOpacity:alpha});
   else entry.line.setOptions({icons:[{icon:{path:'M 0,-1 0,1',strokeColor:entry.stroke,strokeOpacity:alpha,strokeWeight:3,scale:2},offset:'0',repeat:entry.mode==='flight'?'12px':'8px'}]});
  }
  for(const marker of this.markers)marker.el?.classList.toggle('highlighted',!!hover&&marker.id===hover);
 }
 clear(){this.lines.forEach(({line,halo})=>{line.setMap(null);halo.setMap(null);});this.markers.forEach(m=>m.setMap(null));this.lines=[];this.markers=[];}
 destroy(){this.clear();this.listeners.forEach(l=>l.remove());google.maps.event.clearInstanceListeners(this.map);this.root.replaceChildren();}
}
