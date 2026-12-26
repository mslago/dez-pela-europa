import assert from 'node:assert/strict';
import {compute,preset,normalize,moveStop,encodePlan,decodePlan,uid,optionsFor,citiesFor} from '../dist/model.js';
import {CITIES, ROUTES} from '../dist/catalog.js';
const eq=(a,b)=>assert.ok(Math.abs(a-b)<0.00001,`${a} != ${b}`);
let s=normalize(preset('balanced')),a=compute(s);
assert.equal(a.days,16);assert.equal(a.hotelNights,14);assert.equal(a.transitNights,1);assert.equal(a.end,'2027-08-27');eq(a.categories.hostel,599);eq(a.total,2008);eq(a.group,a.withMargin*10);
assert.equal(a.legs.length,5);eq(a.pass.standalone,125);
s.stops[0].nights++;let b=compute(s);assert.equal(b.days,17);eq(b.categories.hostel-a.categories.hostel,52);assert.equal(b.stops[1].arrive,'2027-08-17');
let t={city:'vienna',nights:2,id:uid(),outings:null};s.stops.splice(3,0,t);let c=compute(s);assert.equal(c.stops.length,5);assert.equal(c.legs.length,6);assert.ok(c.total>b.total);assert.ok(c.legs.some(l=>l.b.id==='vienna'));assert.ok(!c.legs.some(l=>l.a.id==='prague'&&l.b.id==='budapest'));
moveStop(s,t.id,-1);assert.equal(compute(s).stops[2].city,'vienna');
s.stops=s.stops.filter(x=>x.id!==t.id);assert.equal(compute(s).stops.length,4);
let first=compute(s).legs[0];s.legs[first.key]={mode:'flight',price:0,hours:3,nights:0};eq(compute(s).legs[0].price,0);
let overnight=compute(s).legs.find(l=>l.mode==='nightbus');let oldDays=compute(s).days;s.legs[overnight.key]={mode:'bus',nights:0,price:95};assert.equal(compute(s).days,oldDays-1);
s.rates.london={hostel:0};eq(compute(s).stops[0].breakdown.hostel,0);
s.roundTrip=false;assert.equal(compute(s).legs.length,s.stops.length);
s.custom['custom-x']={name:'Teste',country:'Portugal',lat:null,lon:null,hostel:10,food:10,local:0,activity:0,night:0,zone:'continental'};s.stops.push({id:'f',city:'custom-x',nights:1,outings:0});
s=normalize(s);let m=compute(s);assert.equal(m.legs.at(-1).mode,'manual');assert.equal(m.stops.at(-1).c.lat,null);assert.equal(m.stops.at(-1).outings,0);
assert.deepEqual(decodePlan(encodePlan(s)),normalize(s));assert.equal(compute(normalize({...s,stops:[]})).total,0);
for(const p of ['short','long']){const result=compute(preset(p));assert.equal(result.days,p==='short'?14:18);assert.ok(result.low<result.withMargin&&result.withMargin<result.high)}
for(const x of Object.values(CITIES))for(const y of Object.values(CITIES)){let o=optionsFor(x,y,s);assert.ok(o.length>0&&o.every(r=>Number.isFinite(r.price)&&Number.isFinite(r.hours)&&r.price>=0&&r.hours>=0));}
assert.equal(normalize({origin:'__proto__',stops:[{city:'__proto__'}]}).stops.length,0);
console.log('All model tests passed.',Object.keys(CITIES).length,'cities;',Object.keys(ROUTES).length,'route/mode records.');


// A named accommodation quote applies only to its original dates and occupancy.
{
 const q=normalize(preset('balanced')), v=compute(q).stops[0];
 Object.assign(q.stops[0],{stayPrice:32,stayName:'Test hostel',stayQuote:{checkin:v.arrive,checkout:v.leave,people:q.people}});
 const verified=compute(normalize(q)).stops[0];
 assert.equal(verified.stayRate,32);assert.equal(verified.stayStale,false);
 for(const altered of [{...q,people:12},{...q,date:'2027-08-13'},{...q,stops:q.stops.map((s,i)=>i===0?{...s,nights:s.nights+1}:s)}]){
  const stale=compute(normalize(altered)).stops[0];
  assert.equal(stale.stayStale,true);assert.equal(stale.stayRate,v.stayRate);assert.equal(stale.stayPrice,null);
 }
 assert.equal(compute(normalize(q)).stops[0].stayRate,32);
}
