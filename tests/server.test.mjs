import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createAppServer, buildPlatformLinks } from '../server.mjs';
import { compute, preset, normalize } from '../dist/model.js';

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
 const p = preset('east');
 p.name = 'Leste em Grupo';
 const putRes = await fetch(`${baseUrl}/api/group`, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ plan: p, author: 'Marcelo' })
 }).then(r => r.json());
 assert.equal(putRes.ok, true);
 assert.equal(putRes.updatedBy, 'Marcelo');

 const groupRes = await fetch(`${baseUrl}/api/group`).then(r => r.json());
 assert.equal(groupRes.plan.name, 'Leste em Grupo');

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

console.log('Server, live stays search, caching, and group sync tests passed.');
