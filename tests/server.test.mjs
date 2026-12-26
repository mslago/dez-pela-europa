import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createAppServer, buildPlatformLinks } from '../server.mjs';
import { compute, preset, normalize } from '../dist/model.js';
import { PRESETS } from '../dist/catalog.js';

assert.equal(PRESETS.length, 4, 'Should only include the 4 original suggested trips');

// 1. Test stayType & custom stayPrice math in model.js
{
 const base = normalize(preset('balanced'));
 const cHostel = compute(base);
 base.stops[0].stayType = 'hotel';
 const cHotel = compute(base);
 assert.ok(cHotel.stops[0].breakdown.hostel > cHostel.stops[0].breakdown.hostel, 'Hotel should cost more than hostel in London');

 base.stops[0].stayPrice = 40;
 base.stops[0].stayName = 'Airbnb Soho';
 base.stops[0].stayUrl = 'https://www.airbnb.pt/rooms/123';
 base.stops[0].stayQuote = { checkin: cHostel.stops[0].arrive, checkout: cHostel.stops[0].leave, people: base.people };
 const n = normalize(base);
 const cCustom = compute(n);
 assert.equal(cCustom.stops[0].stayRate, 40);
 assert.equal(cCustom.stops[0].breakdown.hostel, 40 * n.stops[0].nights);
 assert.equal(cCustom.stops[0].stayName, 'Airbnb Soho');
}

// 2. Test deep-link builder
{
 const links = buildPlatformLinks({ name: 'Londres', country: 'Reino Unido', checkin: '2027-08-12', checkout: '2027-08-16', people: 10 });
 assert.ok(links.airbnbFull.includes('checkin=2027-08-12') && links.airbnbFull.includes('adults=10'));
 assert.ok(links.airbnbSplit.includes('adults=5'));
 assert.ok(links.bookingAll.includes('group_adults=10') && links.bookingAll.includes('no_rooms=5'));
 assert.ok(links.hostelworld.includes('dateFrom=2027-08-12') && links.hostelworld.includes('number_of_guests=10'));
}

// 3. Test server endpoints (shared storage, shortlist voting, Overpass search + caching, SerpApi live search)
const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dez-europa-test-'));
let overpassCalls = 0;
const mockOverpassFetch = async () => {
 overpassCalls++;
 return {
  ok: true,
  json: async () => ({
   elements: [
    { type: 'node', lat: 51.512, lon: -0.125, tags: { name: 'Generator London', tourism: 'hostel', website: 'https://staygenerator.com', internet_access: 'wlan', 'addr:suburb': 'Bloomsbury' } },
    { type: 'node', lat: 51.515, lon: -0.132, tags: { name: 'Soho Group Apartments', tourism: 'apartment', kitchen: 'yes', 'addr:street': 'Dean Street' } },
    { type: 'node', lat: 51.509, lon: -0.118, tags: { name: 'Strand Continental Hotel', tourism: 'hotel', stars: '3', breakfast: 'yes' } }
   ]
  })
 };
};

const { server } = createAppServer({ dataDir: tmpDir, serpApiKey: '', fetchImpl: mockOverpassFetch });
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

try {
 // Static file & traversal check
 const htmlRes = await fetch(`${baseUrl}/`);
 assert.equal(htmlRes.status, 200);
 const htmlText = await htmlRes.text();
 assert.ok(htmlText.includes('Alojamentos'));

 const statusRes = await fetch(`${baseUrl}/api/status`).then(r => r.json());
 assert.equal(statusRes.ok, true);
 assert.equal(statusRes.livePricing, false);

 // Group sync PUT / GET
 const p = preset('balanced');
 p.name = 'Leste em Grupo';
 const putRes = await fetch(`${baseUrl}/api/group`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ plan: p, author: 'Marcelo', baseRevision: statusRes.revision })
 }).then(r => r.json());
 assert.equal(putRes.ok, true);
 assert.equal(putRes.updatedBy, 'Marcelo');

 const groupRes = await fetch(`${baseUrl}/api/group`).then(r => r.json());
 assert.equal(groupRes.plan.name, 'Leste em Grupo');
 // Clients editing the same revision cannot silently replace each other.
 const planA=structuredClone(groupRes.plan),planB=structuredClone(groupRes.plan);
 planA.stops[0].nights++;planB.stops[1].nights++;
 const sendPlan=(plan,revision,saved)=>fetch(baseUrl+'/api/group',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({plan,baseRevision:revision,saved})});
 assert.equal((await sendPlan(planA,groupRes.revision)).status,200);
 assert.equal((await sendPlan(planB,groupRes.revision)).status,409);
 assert.equal((await sendPlan(planB,undefined)).status,428);
 const afterRace=await fetch(baseUrl+'/api/group').then(r=>r.json());
 assert.equal(afterRace.plan.stops[0].nights,planA.stops[0].nights);
 assert.equal(afterRace.plan.stops[1].nights,groupRes.plan.stops[1].nights);


 const ownerInes='1'.repeat(64), ownerMarcelo='2'.repeat(64);
 // Saved group trip proposals with author attribution & voting
 const saveTrip = await fetch(`${baseUrl}/api/saved`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Proposal-Owner': ownerInes },
  body: JSON.stringify({
   author: 'Inês',
   item: { name: 'Roteiro da Inês', author: 'Inês', notes: 'Mais tempo em Paris', state: preset('long') }
  })
 }).then(r => r.json());
 assert.equal(saveTrip.ok, true);
 assert.equal(saveTrip.saved.length, 1);
 assert.equal(saveTrip.saved[0].author, 'Inês');
 assert.equal(saveTrip.saved[0].notes, 'Mais tempo em Paris');
 assert.deepEqual(saveTrip.saved[0].votes, ['Inês']);

 assert.equal(saveTrip.saved[0].canDelete,true);
 assert.equal(Object.hasOwn(saveTrip.saved[0],'ownerHash'),false);
 const savedId = saveTrip.saved[0].id;
 const ownerView=await fetch(baseUrl+'/api/group',{headers:{'X-Proposal-Owner':ownerInes}}).then(r=>r.json());
 const otherView=await fetch(baseUrl+'/api/group',{headers:{'X-Proposal-Owner':ownerMarcelo}}).then(r=>r.json());
 assert.equal(ownerView.saved[0].canDelete,true);
 assert.equal(otherView.saved[0].canDelete,false);
 assert.equal(Object.hasOwn(otherView.saved[0],'ownerHash'),false);
 assert.equal((await fetch(baseUrl+'/api/saved/'+savedId,{method:'DELETE',headers:{'X-Proposal-Owner':ownerMarcelo}})).status,403);
 assert.equal((await fetch(baseUrl+'/api/saved/'+savedId,{method:'DELETE'})).status,403);
 // Matching the public nickname or submitting a forged ownerHash cannot overwrite a proposal.
 const attempt=await fetch(baseUrl+'/api/saved',{method:'POST',headers:{'Content-Type':'application/json','X-Proposal-Owner':ownerMarcelo},body:JSON.stringify({author:'Inês',item:{...saveTrip.saved[0],name:'Overwrite attempt',ownerHash:'3'.repeat(64)}})});
 assert.equal(attempt.status,409);

 const voteTrip = await fetch(`${baseUrl}/api/saved/vote`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ id: savedId, author: 'Marcelo' })
 }).then(r => r.json());
 assert.deepEqual(voteTrip.saved[0].votes, ['Inês', 'Marcelo']);
 // Plan updates cannot overwrite separately saved proposals or votes.
 const latest=await fetch(baseUrl+'/api/group').then(r=>r.json());
 assert.equal((await sendPlan(latest.plan,latest.revision,[])).status,200);
 const intact=await fetch(baseUrl+'/api/group').then(r=>r.json());
 assert.deepEqual(intact.saved[0].votes,['Inês','Marcelo']);
 // Publishing another person's draft must not replace the first proposal.
 const proposalB=structuredClone(intact.saved[0].state);
 proposalB.stops[0].nights++;
 const newProposal=await fetch(baseUrl+'/api/saved',{method:'POST',headers:{'Content-Type':'application/json','X-Proposal-Owner':ownerMarcelo},body:JSON.stringify({author:'Marcelo',item:{name:'Roteiro do Marcelo',state:proposalB}})}).then(r=>r.json());
 assert.equal(newProposal.saved.length,2);
 assert.equal(newProposal.saved.find(x=>x.id===savedId).state.stops[0].nights,intact.saved[0].state.stops[0].nights);
 assert.equal(newProposal.saved[0].state.stops[0].nights,proposalB.stops[0].nights);
 assert.deepEqual(newProposal.saved.find(x=>x.id===savedId).votes,['Inês','Marcelo']);
 assert.equal(newProposal.saved[0].canDelete,true);
 assert.equal(newProposal.saved.find(x=>x.id===savedId).canDelete,false);
 await fetch(baseUrl+'/api/saved/'+newProposal.saved[0].id,{method:'DELETE',headers:{'X-Proposal-Owner':ownerMarcelo}});



 const delTrip = await fetch(`${baseUrl}/api/saved/${savedId}`, { method: 'DELETE', headers: { 'X-Proposal-Owner': ownerInes } }).then(r => r.json());
 assert.equal(delTrip.saved.length, 0);

 // Shortlist add, vote, delete
 const addShort = await fetch(`${baseUrl}/api/shortlist`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
   author: 'Marcelo',
   item: { city: 'prague', title: 'Airbnb Old Town', kind: 'airbnb', pricePerPersonNight: 31, totalGroupPrice: 930, nights: 3, url: 'https://www.airbnb.pt/rooms/999' }
  })
 }).then(r => r.json());
 assert.equal(addShort.ok, true);
 assert.equal(addShort.shortlist.length, 1);
 const itemId = addShort.shortlist[0].id;
 assert.deepEqual(addShort.shortlist[0].votes, ['Marcelo']);

 const voteRes = await fetch(`${baseUrl}/api/shortlist/vote`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ id: itemId, author: 'Inês' })
 }).then(r => r.json());
 assert.deepEqual(voteRes.shortlist[0].votes, ['Marcelo', 'Inês']);

 // Stays search + disk cache
 const search1 = await fetch(`${baseUrl}/api/stays/search?city=london&checkin=2027-08-12&checkout=2027-08-16&people=10&kind=all`).then(r => r.json());
 assert.equal(search1.ok, true);
 assert.equal(search1.provider, 'osm_overpass');
 assert.equal(search1.items.length, 3);
 assert.equal(overpassCalls, 1);

 const search2 = await fetch(`${baseUrl}/api/stays/search?city=london&checkin=2027-08-12&checkout=2027-08-16&people=10&kind=all`).then(r => r.json());
 assert.equal(search2.cached, true);
 assert.equal(overpassCalls, 1, 'Second request must hit 24h disk cache');
 const defaultSearch=await fetch(baseUrl+'/api/stays/search?city=london').then(r=>r.json());
 assert.equal(defaultSearch.people,10);
 assert.equal(defaultSearch.estimates.hostel,52);
 assert.equal((await fetch(baseUrl+'/api/stays/search?checkin=2027-08-20&checkout=2027-08-18')).status,400);
 assert.equal((await fetch(baseUrl+'/api/stays/search?checkin=2027-02-31&checkout=2027-03-10')).status,400);


 // Delete shortlist
 const delRes = await fetch(`${baseUrl}/api/shortlist/${itemId}`, { method: 'DELETE' }).then(r => r.json());
 assert.equal(delRes.shortlist.length, 0);
} finally {
 await new Promise(resolve => server.close(resolve));
 await fs.rm(tmpDir, { recursive: true, force: true });
}

// 4. Test SerpApi live pricing tier
const tmpDir2 = await fs.mkdtemp(path.join(os.tmpdir(), 'dez-europa-serp-'));
const mockSerpFetch = async () => ({
 ok: true,
 json: async () => ({
  properties: [
   {
    name: 'Bairro Judeu Loft',
    type: 'Apartamento inteiro',
    overall_rating: 4.8,
    reviews: 142,
    rate_per_night: { extracted_lowest: 320 },
    amenities: ['Wi-Fi gratuito', 'Cozinha', 'Ar condicionado'],
    images: [{ thumbnail: 'https://example.com/loft.jpg' }],
    link: 'https://www.airbnb.pt/rooms/555'
   }
  ]
 })
});
const { server: s2 } = createAppServer({ dataDir: tmpDir2, serpApiKey: 'test-key', fetchImpl: mockSerpFetch });
await new Promise(resolve => s2.listen(0, '127.0.0.1', resolve));
try {
 const serpUrl = `http://127.0.0.1:${s2.address().port}`;
 const live = await fetch(`${serpUrl}/api/stays/search?city=budapest&checkin=2027-08-23&checkout=2027-08-27&people=10&kind=airbnb`).then(r => r.json());
 assert.equal(live.provider, 'serpapi_google_hotels');
 assert.equal(live.livePricing, true);
 assert.equal(live.items[0].pricePerPersonNight, 32); // 320 EUR / 10 people
 assert.equal(live.items[0].totalGroupPrice, 1280); // 32 * 4 nights * 10 people
} finally {
 await new Promise(resolve => s2.close(resolve));
 await fs.rm(tmpDir2, { recursive: true, force: true });
}

// 5. Test GROUP_PASSWORD auth gate, signed session cookie, logout, robots.txt & brute-force rate limiter
const tmpDir3 = await fs.mkdtemp(path.join(os.tmpdir(), 'dez-europa-auth-'));
const { server: s3 } = createAppServer({ dataDir: tmpDir3, groupPassword: 'europa2027-secret', fetchImpl: mockOverpassFetch });
await new Promise(resolve => s3.listen(0, '127.0.0.1', resolve));
try {
 const authUrl = `http://127.0.0.1:${s3.address().port}`;

 const robots = await fetch(`${authUrl}/robots.txt`);
 assert.equal(robots.status, 200);
 assert.equal(robots.headers.get('x-robots-tag'), 'noindex, nofollow');
 assert.ok((await robots.text()).includes('Disallow: /'));

 const st = await fetch(`${authUrl}/api/status`).then(r => r.json());
 assert.equal(st.authRequired, true);
 assert.equal(st.authenticated, false);

 // Unauthenticated API requests must be blocked with 401
 assert.equal((await fetch(`${authUrl}/api/group`)).status, 401);
 assert.equal((await fetch(`${authUrl}/api/stays/search?city=london`)).status, 401);
 assert.equal((await fetch(`${authUrl}/api/shortlist`, { method: 'POST', body: '{}' })).status, 401);

 // Wrong password -> 401
 const bad = await fetch(`${authUrl}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.99' },
  body: JSON.stringify({ password: 'wrong' })
 });
 assert.equal(bad.status, 401);

 // Brute-force protection -> after 8 failures from same IP, returns 429
 for (let i = 0; i < 7; i++) {
  await fetch(`${authUrl}/api/auth/login`, {
   method: 'POST',
   headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.99' },
   body: JSON.stringify({ password: 'wrong' })
  });
 }
 const locked = await fetch(`${authUrl}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.99' },
  body: JSON.stringify({ password: 'europa2027-secret' })
 });
 assert.equal(locked.status, 429, 'Locked out IP cannot brute force');

 // Valid login from legitimate friend IP -> 200 + signed HttpOnly cookie
 const good = await fetch(`${authUrl}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '198.51.100.10' },
  body: JSON.stringify({ password: 'europa2027-secret' })
 });
 assert.equal(good.status, 200);
 const setCookie = good.headers.get('set-cookie') || '';
 assert.ok(setCookie.includes('dez_session=') && setCookie.includes('HttpOnly'));
 const cookiePair = setCookie.split(';')[0];

 // Authenticated request now succeeds
 const authedGroup = await fetch(`${authUrl}/api/group`, { headers: { Cookie: cookiePair } });
 assert.equal(authedGroup.status, 200);

 // Tampered cookie is rejected
 const tampered = await fetch(`${authUrl}/api/group`, { headers: { Cookie: cookiePair + 'x' } });
 assert.equal(tampered.status, 401);
} finally {
 await new Promise(resolve => s3.close(resolve));
 await fs.rm(tmpDir3, { recursive: true, force: true });
}

console.log('Server, auth gate, rate limits, live stays search, caching, and group sync tests passed.');


// Ownership survives server restart; proposals created before owner tokens stay protected.
{
 const folder=await fs.mkdtemp(path.join(os.tmpdir(),'dez-europa-owner-'));
 const token='a'.repeat(64), legacyId='legacy-1';
 const initial={revision:1,plan:preset('balanced'),saved:[{id:legacyId,name:'Proposta antiga',author:'Inês',state:preset('short'),votes:[]}],shortlist:[]};
 await fs.writeFile(path.join(folder,'group-store.json'),JSON.stringify(initial));
 let serverInstance;
 let publishedId;
 try{
  for(let stage=0;stage<2;stage++){
   const {server}=createAppServer({dataDir:folder,groupPassword:'',serpApiKey:''});
   serverInstance=server;
   await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
   const base='http://127.0.0.1:'+server.address().port;
   const headers={'X-Proposal-Owner':token,'Content-Type':'application/json'};
   const view=await fetch(base+'/api/group',{headers}).then(r=>r.json());
   assert.equal(view.saved.find(x=>x.id===legacyId).canDelete,false);
   assert.equal((await fetch(base+'/api/saved/'+legacyId,{method:'DELETE',headers})).status,403);
   if(stage===0){
    const body=JSON.stringify({author:'Inês',item:{name:'Nova proposta',state:preset('balanced')}});
    assert.equal((await fetch(base+'/api/saved',{method:'POST',headers:{'Content-Type':'application/json'},body})).status,400);
    const created=await fetch(base+'/api/saved',{method:'POST',headers,body}).then(r=>r.json());
    assert.equal(created.ok,true);
    publishedId=created.saved[0].id;
    assert.equal(created.saved[0].canDelete,true);
   }else{
    assert.equal(view.saved.find(x=>x.id===publishedId).canDelete,true);
    assert.equal((await fetch(base+'/api/saved/'+publishedId,{method:'DELETE',headers})).status,200);
   }
   await new Promise(resolve=>server.close(resolve));serverInstance=null;
  }
 }finally{
  if(serverInstance)await new Promise(resolve=>serverInstance.close(resolve));
  await fs.rm(folder,{recursive:true,force:true});
 }
}
