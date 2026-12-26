// Pointer-driven sorting: the card is lifted into its own fixed-position layer.
// The incoming leg travels with its destination during the preview, but the
// actual legs, dates and prices are computed from the model only on drop.
export function destinationIndex(centers,current,dragCenter){
 let target=current;
 while(target>0&&dragCenter<centers[target-1])target--;
 while(target<centers.length-1&&dragCenter>centers[target+1])target++;
 return target;
}
const reduceMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
export class RouteSorter{
 constructor(list,onMove){
  this.list=list;this.onMove=onMove;this.active=null;this.animations=new Map();this.landing=null;
  list.addEventListener('pointerdown',e=>this.down(e));
  list.addEventListener('pointermove',e=>this.move(e));
  list.addEventListener('pointerup',e=>this.up(e));
  list.addEventListener('pointercancel',e=>{if(this.active?.pointer===e.pointerId)this.finish(false,false)});
  list.addEventListener('lostpointercapture',e=>{if(this.active?.pointer===e.pointerId)this.finish(false,false)});
  list.addEventListener('contextmenu',e=>{if(this.active||e.target.closest('[data-drag]'))e.preventDefault()});
  list.addEventListener('keydown',e=>this.key(e));
  window.addEventListener('keydown',e=>{if(e.key==='Escape'&&this.active){e.preventDefault();this.finish(false)}});
  window.addEventListener('blur',()=>this.cancel());
  window.addEventListener('resize',()=>this.cancel());
  document.addEventListener('visibilitychange',()=>{if(document.hidden)this.cancel()});
 }
 groups(){return [...this.list.children].filter(e=>e.classList.contains('route-destination'));}
 down(e){
  if(this.active||!e.isPrimary||e.button!==0)return;
  const handle=e.target.closest('[data-drag]'),card=e.target.closest('[data-stop]');
  // Touch starts only from the clearly visible handle so the rest of the
  // itinerary remains a normal scroll surface. Mouse can grab blank card areas.
  if(!card||(!handle&&(e.pointerType!=='mouse'||e.target.closest('button,input,select,textarea,a'))))return;
  const group=card.closest('.route-destination'),order=this.groups(),original=order.indexOf(group);
  if(original<0||order.length<2)return;
  this.clearLanding();
  const r=card.getBoundingClientRect();
  this.active={pointer:e.pointerId,group,card,id:group.dataset.sortId,order,original,tail:order.at(-1).nextElementSibling,
   startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,offsetX:e.clientX-r.left,offsetY:e.clientY-r.top,
   width:r.width,height:r.height,started:false,frame:0,clone:null};
  // Capture on the stationary list itself; moving the group does not break it.
  try{this.list.setPointerCapture(e.pointerId)}catch{this.active=null;return}
  e.preventDefault();
  if(handle&&e.pointerType==='mouse')handle.focus({preventScroll:true});
 }
 move(e){
  const d=this.active;if(!d||d.pointer!==e.pointerId)return;
  d.x=e.clientX;d.y=e.clientY;
  if(!d.started&&Math.hypot(d.x-d.startX,d.y-d.startY)>=5)this.lift(d);
  if(d.started)e.preventDefault();
 }
 lift(d){
  d.started=true;
  const clone=d.card.cloneNode(true);
  clone.removeAttribute('id');clone.removeAttribute('data-stop');
  clone.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
  clone.querySelectorAll('button,input,select,a').forEach(n=>n.setAttribute('tabindex','-1'));
  clone.setAttribute('aria-hidden','true');clone.inert=true;
  clone.classList.add('drag-float');clone.style.width=d.width+'px';clone.style.height=d.height+'px';
  d.clone=clone;document.body.append(clone);
  d.card.classList.add('sort-placeholder');d.group.classList.add('sort-moving');
  this.list.classList.add('sorting');document.body.classList.add('route-sorting');
  this.placeFloat(d);
  const tick=()=>{if(this.active!==d)return;this.autoScroll(d);this.update(d);d.frame=requestAnimationFrame(tick)};
  d.frame=requestAnimationFrame(tick);
 }
 floatPosition(d){return {x:d.x-d.offsetX,y:d.y-d.offsetY};}
 placeFloat(d){
  const {x,y}=this.floatPosition(d);d.clone.style.transform=`translate3d(${x}px,${y}px,0) rotate(-1.1deg) scale(1.015)`;
 }
 autoScroll(d){
  // The sticky navigation remains reachable; near an edge, scroll the page
  // gradually rather than requiring users to end a long drag prematurely.
  const h=window.innerHeight,edge=Math.min(105,h*.2),top=80;
  let amount=0;
  if(d.y>h-edge)amount=Math.min(22,Math.max(0,(d.y-(h-edge))/edge*22));
  else if(d.y<top+edge)amount=-Math.min(22,Math.max(0,(top+edge-d.y)/edge*22));
  if(amount)window.scrollBy(0,amount);
 }
 update(d){
  this.placeFloat(d);
  const groups=this.groups(),current=groups.indexOf(d.group);
  if(current<0){this.finish(false,false);return}
  const top=this.list.getBoundingClientRect().top+this.list.clientTop;
  // offsetTop is the actual layout position, not the current FLIP animation
  // transform. This prevents a card oscillating back into its previous slot.
  const centers=groups.map(g=>{const c=g.querySelector('.stop');return top+g.offsetTop+c.offsetTop+c.offsetHeight/2});
  const center=d.y-d.offsetY+d.height/2,target=destinationIndex(centers,current,center);
  if(target===current)return;
  const before=groups.map(g=>[g,g.getBoundingClientRect().top]);
  this.cancelAnimations();
  this.list.insertBefore(d.group,target>current?groups[target].nextElementSibling:groups[target]);
  if(!reduceMotion())for(const [g,y] of before){
   if(g===d.group)continue;
   const shift=y-g.getBoundingClientRect().top;
   if(Math.abs(shift)<1)continue;
   const a=g.animate([{transform:`translateY(${shift}px)`},{transform:'translateY(0)'}],{duration:185,easing:'cubic-bezier(.2,.8,.2,1)'});
   this.animations.set(g,a);a.onfinish=()=>{if(this.animations.get(g)===a)this.animations.delete(g)};
  }
 }
 cancelAnimations(){for(const a of this.animations.values())a.cancel();this.animations.clear();}
 up(e){
  const d=this.active;if(!d||d.pointer!==e.pointerId)return;
  d.x=e.clientX;d.y=e.clientY;
  if(d.started){
   this.update(d);
   if(this.active!==d)return;
   const r=this.list.getBoundingClientRect();
   const inside=d.x>=r.left-55&&d.x<=r.right+55&&d.y>=r.top-90&&d.y<=r.bottom+90;
   this.finish(inside);
  }else this.finish(false,false);
 }
 cancel(){if(this.active)this.finish(false,false);this.clearLanding();}
 finish(commit,animate=true){
  const d=this.active;if(!d)return;
  this.active=null;cancelAnimationFrame(d.frame);this.cancelAnimations();
  try{if(this.list.hasPointerCapture(d.pointer))this.list.releasePointerCapture(d.pointer)}catch{}
  if(!d.started)return;
  const target=this.groups().indexOf(d.group);
  if(!commit||target<0){
   // Put the temporary DOM preview back; the real model has not changed.
   if(d.order.every(g=>g.parentNode===this.list))for(const g of d.order)this.list.insertBefore(g,d.tail);
  }
  d.card.classList.remove('sort-placeholder');d.group.classList.remove('sort-moving');
  this.list.classList.remove('sorting');document.body.classList.remove('route-sorting');
  const moved=commit&&target>=0&&target!==d.original;
  if(moved)this.onMove(d.id,target);
  const card=this.groups().find(g=>g.dataset.sortId===d.id)?.querySelector('.stop');
  if(!animate||reduceMotion()||!card||!card.getBoundingClientRect().width){d.clone.remove();return}
  const r=card.getBoundingClientRect();card.classList.add('sort-landing');
  const landing={clone:d.clone,card,animation:null};
  this.landing=landing;
  landing.animation=d.clone.animate([{transform:d.clone.style.transform},{transform:`translate3d(${r.left}px,${r.top}px,0) rotate(0) scale(1)`}],{duration:155,easing:'cubic-bezier(.18,.8,.2,1)',fill:'forwards'});
  landing.animation.onfinish=()=>{if(this.landing===landing)this.clearLanding()};
 }
 clearLanding(){const l=this.landing;if(!l)return;this.landing=null;l.animation?.cancel();l.clone.remove();l.card.classList.remove('sort-landing');}
 key(e){
  const grip=e.target.closest('[data-drag]');if(!grip||!['ArrowUp','ArrowDown'].includes(e.key))return;
  const groups=this.groups(),group=grip.closest('.route-destination'),from=groups.indexOf(group),to=from+(e.key==='ArrowUp'?-1:1);
  if(from<0||to<0||to>=groups.length)return;
  e.preventDefault();const id=group.dataset.sortId;this.onMove(id,to);
  this.groups().find(g=>g.dataset.sortId===id)?.querySelector('[data-drag]')?.focus({preventScroll:true});
 }
}
