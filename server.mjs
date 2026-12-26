import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CITIES } from './dist/catalog.js';
import { normalize, preset, stayEstimatesFor, uid } from './dist/model.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');

// Load .env if present without overriding existing environment variables
const envPath = path.join(__dirname, '.env');
if (existsSync(envPath)) {
 for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const eq = trimmed.indexOf('=');
  if (eq < 1) continue;
  const k = trimmed.slice(0, eq).trim();
  const v = trimmed.slice(eq + 1).trim().replace(/^(['"])(.*)\1$/, '$2');
  if (!(k in process.env)) process.env[k] = v;
 }
}

const MIME = {
 '.html': 'text/html; charset=utf-8',
 '.css': 'text/css; charset=utf-8',
 '.js': 'text/javascript; charset=utf-8',
 '.mjs': 'text/javascript; charset=utf-8',
 '.json': 'application/json; charset=utf-8',
 '.jpg': 'image/jpeg',
 '.jpeg': 'image/jpeg',
 '.png': 'image/png',
 '.webp': 'image/webp',
 '.svg': 'image/svg+xml',
 '.ico': 'image/x-icon'
};

const SESSION_COOKIE = 'dez_session';
const SESSION_TTL_MS = 60 * 24 * 3600 * 1000; // 60 days

const clean = (s, n = 120) => String(s ?? '').trim().slice(0, n);
const safeUrl = u => {
 const s = clean(u, 500);
 return /^https?:\/\//i.test(s) ? s : '';
};
const clampNum = (v, min, max, d) => {
 if (v === null || v === undefined || v === '') return d;
 const n = Number(v);
 return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};
const sha256 = str => crypto.createHash('sha256').update(String(str ?? ''), 'utf8').digest();

function parseCookies(header) {
 const out = {};
 if (!header) return out;
 for (const part of String(header).split(';')) {
  const eq = part.indexOf('=');
  if (eq < 1) continue;
  const k = part.slice(0, eq).trim();
  const v = part.slice(eq + 1).trim();
  out[k] = v;
 }
 return out;
}

function clientIp(req) {
 const remote = req.socket?.remoteAddress || 'unknown';
 const isLoopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
 if (isLoopback && req.headers['x-forwarded-for']) {
  return String(req.headers['x-forwarded-for']).split(',')[0].trim() || remote;
 }
 return remote;
}

function createRateLimiter(maxHits, windowMs) {
 const buckets = new Map();
 return {
  check(key) {
   const now = Date.now();
   const hits = (buckets.get(key) || []).filter(t => now - t < windowMs);
   if (hits.length >= maxHits) {
    buckets.set(key, hits);
    return false;
   }
   hits.push(now);
   buckets.set(key, hits);
   if (buckets.size > 2000) {
    for (const [k, arr] of buckets) {
     if (!arr.length || now - arr[arr.length - 1] >= windowMs) buckets.delete(k);
    }
   }
   return true;
  },
  peekAllowed(key) {
   const now = Date.now();
   const hits = (buckets.get(key) || []).filter(t => now - t < windowMs);
   buckets.set(key, hits);
   return hits.length < maxHits;
  },
  record(key) {
   const now = Date.now();
   const hits = (buckets.get(key) || []).filter(t => now - t < windowMs);
   hits.push(now);
   buckets.set(key, hits);
  },
  reset(key) {
   buckets.delete(key);
  }
 };
}

export function buildPlatformLinks({ name, country, checkin, checkout, people = 10 }) {
 const place = [name, country].filter(Boolean).join(', ');
 const qPlace = encodeURIComponent(place);
 const slug = encodeURIComponent([name, country].filter(Boolean).join('--'));
 const half = Math.max(1, Math.ceil(people / 2));
 const rooms = Math.max(1, Math.ceil(people / 2));
 const bookingBase = `https://www.booking.com/searchresults.pt-pt.html?ss=${qPlace}&checkin=${encodeURIComponent(checkin)}&checkout=${encodeURIComponent(checkout)}&group_adults=${people}&no_rooms=${rooms}&group_children=0`;
 return {
  airbnbFull: `https://www.airbnb.pt/s/${slug}/homes?checkin=${encodeURIComponent(checkin)}&checkout=${encodeURIComponent(checkout)}&adults=${Math.min(16, people)}`,
  airbnbSplit: `https://www.airbnb.pt/s/${slug}/homes?checkin=${encodeURIComponent(checkin)}&checkout=${encodeURIComponent(checkout)}&adults=${half}`,
  airbnbSplitGuests: half,
  bookingAll: bookingBase,
  bookingHostels: `${bookingBase}&nflt=ht_id%3D203`,
  bookingApartments: `${bookingBase}&nflt=ht_id%3D201`,
  bookingRooms: rooms,
  hostelworld: `https://www.hostelworld.com/s?q=${qPlace}&dateFrom=${encodeURIComponent(checkin)}&dateTo=${encodeURIComponent(checkout)}&number_of_guests=${people}`,
  googleHotels: `https://www.google.com/travel/search?q=${encodeURIComponent(`alojamento em ${place}`)}&hl=pt-PT&gl=pt`
 };
}

function parseMoney(val) {
 if (typeof val === 'number' && Number.isFinite(val)) return val;
 if (!val) return null;
 const cleaned = String(val).replace(/[^\d.,]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.');
 const num = Number.parseFloat(cleaned);
 return Number.isFinite(num) && num > 0 ? num : null;
}

function hashSeed(str) {
 let h = 2166136261;
 for (let i = 0; i < str.length; i++) {
  h ^= str.charCodeAt(i);
  h = Math.imul(h, 16777619);
 }
 return h >>> 0;
}

function nightsBetween(checkin, checkout) {
 const a = Date.parse(`${checkin}T00:00:00Z`);
 const b = Date.parse(`${checkout}T00:00:00Z`);
 if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 2;
 return Math.max(1, Math.min(60, Math.round((b - a) / 86400000)));
}

function normalizeSavedItem(raw, authorFallback = 'Grupo') {
 if (!raw || typeof raw !== 'object' || !raw.state) return null;
 const votes = Array.isArray(raw.votes) ? [...new Set(raw.votes.map(v => clean(v, 32)).filter(Boolean))].slice(0, 30) : [];
 return {
  id: /^[a-zA-Z0-9_-]{4,48}$/.test(raw.id || '') ? raw.id : uid(),
  name: clean(raw.name, 75) || 'Plano',
  author: clean(raw.author || authorFallback, 32) || 'Grupo',
  notes: clean(raw.notes, 180),
  votes,
  date: raw.date || new Date().toISOString(),
  state: normalize(raw.state),
  ownerHash: typeof raw.ownerHash === 'string' && /^[a-f0-9]{64}$/.test(raw.ownerHash) ? raw.ownerHash : null
 };
}

// Nicknames are display labels, not authentication. A random browser secret
// proves ownership of proposals created on that browser.
function proposalOwnerHash(req) {
 const token = req.headers['x-proposal-owner'];
 return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token) ? sha256(token).toString('hex') : null;
}
function ownsProposal(item, hash) {
 return Boolean(hash && item.ownerHash &&
  crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(item.ownerHash, 'hex')));
}
function publicSaved(items, req) {
 const hash = proposalOwnerHash(req);
 return items.map(({ ownerHash, ...item }) => ({
  ...item, shared: true, canDelete: ownsProposal({ ownerHash }, hash)
 }));
}

function normalizeShortlistItem(raw, authorFallback = 'Grupo') {
 if (!raw || typeof raw !== 'object') return null;
 const title = clean(raw.title, 100);
 const city = clean(raw.city, 60);
 if (!title || !city) return null;
 const kind = ['hostel', 'airbnb', 'hotel'].includes(raw.kind) ? raw.kind : 'hostel';
 const nights = Math.round(clampNum(raw.nights, 1, 60, 2));
 const pricePerPersonNight = Math.round(clampNum(raw.pricePerPersonNight, 1, 5000, 40) * 100) / 100;
 const totalGroupPrice = Math.round(clampNum(raw.totalGroupPrice, 0, 500000, 0));
 const votes = Array.isArray(raw.votes) ? [...new Set(raw.votes.map(v => clean(v, 32)).filter(Boolean))].slice(0, 30) : [];
 return {
  id: /^[a-zA-Z0-9_-]{4,48}$/.test(raw.id || '') ? raw.id : uid(),
  city,
  title,
  kind,
  pricePerPersonNight,
  totalGroupPrice,
  unitsLabel: clean(raw.unitsLabel, 65),
  people: raw.people == null ? null : Math.round(clampNum(raw.people, 1, 100, 10)),
  nights,
  checkin: /^\d{4}-\d{2}-\d{2}$/.test(raw.checkin || '') ? raw.checkin : '',
  checkout: /^\d{4}-\d{2}-\d{2}$/.test(raw.checkout || '') ? raw.checkout : '',
  rating: raw.rating ? Math.round(clampNum(raw.rating, 1, 10, 4.5) * 10) / 10 : null,
  url: safeUrl(raw.url),
  image: safeUrl(raw.image),
  notes: clean(raw.notes, 180),
  addedBy: clean(raw.addedBy || authorFallback, 32) || 'Grupo',
  votes,
  createdAt: raw.createdAt || new Date().toISOString()
 };
}

async function fetchSerpApiStays({ serpApiKey, fetchImpl, cityObj, name, country, checkin, checkout, nights, people, kind, split }) {
 const runQuery = async (mode) => {
  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_hotels');
  url.searchParams.set('api_key', serpApiKey);
  url.searchParams.set('check_in_date', checkin);
  url.searchParams.set('check_out_date', checkout);
  url.searchParams.set('currency', 'EUR');
  url.searchParams.set('hl', 'pt');
  url.searchParams.set('gl', 'pt');
  if (mode === 'airbnb') {
   url.searchParams.set('q', `${name} ${country}`);
   url.searchParams.set('vacation_rentals', 'true');
   const unitGuests = Math.min(10, split ? Math.max(1, Math.ceil(people / 2)) : people);
   url.searchParams.set('adults', String(unitGuests));
  } else if (mode === 'hostel') {
   url.searchParams.set('q', `hostels in ${name} ${country}`);
   url.searchParams.set('adults', '2');
  } else {
   url.searchParams.set('q', `hotels in ${name} ${country}`);
   url.searchParams.set('adults', '2');
  }
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(11000) });
  if (!res.ok) throw new Error(`SerpApi HTTP ${res.status}`);
  const data = await res.json();
  if (data.error) throw new Error(data.error);
  const props = Array.isArray(data.properties) ? data.properties : [];
  return props.slice(0, mode === kind ? 14 : 6).map((p, idx) => {
   const unitRate =
    parseMoney(p.rate_per_night?.extracted_lowest) ??
    parseMoney(p.rate_per_night?.lowest) ??
    (parseMoney(p.total_rate?.extracted_lowest) ? parseMoney(p.total_rate.extracted_lowest) / nights : null);
   const est = stayEstimatesFor(cityObj);
   let pricePerPersonNight;
   let unitsLabel;
   if (mode === 'airbnb') {
    const unitGuests = Math.min(10, split ? Math.max(1, Math.ceil(people / 2)) : people);
    const units = Math.ceil(people / unitGuests);
    pricePerPersonNight = unitRate ? Math.round((unitRate * units / people) * 100) / 100 : est.airbnb;
    unitsLabel = units > 1 ? `${units} apartamentos (${Math.ceil(people / units)} pess./unid.)` : `1 alojamento inteiro (${people} pess.)`;
   } else if (mode === 'hostel') {
    pricePerPersonNight = unitRate ? Math.round(unitRate / 2 * 100) / 100 : est.hostel;
    unitsLabel = `Dormitório / camas para ${people} pess.`;
   } else {
    const rooms = Math.max(1, Math.ceil(people / 2));
    pricePerPersonNight = unitRate ? Math.round((unitRate * rooms / people) * 100) / 100 : est.hotel;
    unitsLabel = `${rooms} quarto${rooms > 1 ? 's' : ''} duplo${rooms > 1 ? 's' : ''}`;
   }
   const thumb = p.images?.[0]?.thumbnail || p.images?.[0]?.original_image || '';
   const amenities = Array.isArray(p.amenities) ? p.amenities.slice(0, 4) : [];
   return {
    id: `serp-${mode}-${idx}-${hashSeed(p.name || String(idx)).toString(36)}`,
    title: clean(p.name, 95) || 'Alojamento',
    kind: mode,
    badge: mode === 'airbnb' ? (clean(p.type, 34) || 'Apartamento / Casa') : mode === 'hostel' ? 'Hostel' : (p.extracted_hotel_class ? `Hotel ${p.extracted_hotel_class}★` : 'Hotel'),
    neighborhood: clean(p.neighborhood || p.description || `${name}, ${country}`, 90),
    rating: p.overall_rating ? Math.round(Number(p.overall_rating) * 10) / 10 : null,
    reviews: p.reviews ? Number(p.reviews) : null,
    amenities,
    image: safeUrl(thumb),
    pricePerPersonNight,
    totalPersonStay: Math.round(pricePerPersonNight * nights),
    totalGroupPrice: Math.round(pricePerPersonNight * nights * people),
    unitsLabel,
    livePrice: unitRate != null,
    sourceLabel: unitRate != null ? 'Google Hotels · Preço observado' : 'Estimativa',
    priceBasis: unitRate == null ? 'Estimativa do catálogo (sem preço do fornecedor)' : mode === 'airbnb'
     ? 'Pesquisa para '+Math.min(10, split ? Math.max(1, Math.ceil(people / 2)) : people)+' hóspedes por unidade; número de unidades e taxas por confirmar.'
     : 'Pesquisa para 2 hóspedes; extrapolada para '+people+' pessoas. Camas/quartos e taxas por confirmar.',
    url: safeUrl(p.link) || buildPropertyFallbackUrl({ title: p.name, name, country, checkin, checkout, people, kind: mode, split })
   };
  });
 };

 const modes = kind === 'all' ? ['hostel', 'airbnb', 'hotel'] : [kind];
 const settled = await Promise.allSettled(modes.map(runQuery));
 const items = settled.flatMap(r => (r.status === 'fulfilled' ? r.value : []));
 if (!items.length) {
  const firstErr = settled.find(r => r.status === 'rejected')?.reason;
  throw firstErr || new Error('Sem resultados ao vivo');
 }
 return items;
}

function buildPropertyFallbackUrl({ title, name, country, checkin, checkout, people, kind, split }) {
 const q = encodeURIComponent([title, name, country].filter(Boolean).join(' '));
 const rooms = Math.max(1, Math.ceil(people / 2));
 if (kind === 'airbnb') {
  const guests = split ? Math.max(1, Math.ceil(people / 2)) : Math.min(16, people);
  const slug = encodeURIComponent([name, country].filter(Boolean).join('--'));
  return `https://www.airbnb.pt/s/${slug}/homes?checkin=${encodeURIComponent(checkin)}&checkout=${encodeURIComponent(checkout)}&adults=${guests}&query=${encodeURIComponent(title || name)}`;
 }
 return `https://www.booking.com/searchresults.pt-pt.html?ss=${q}&checkin=${encodeURIComponent(checkin)}&checkout=${encodeURIComponent(checkout)}&group_adults=${people}&no_rooms=${rooms}&group_children=0`;
}

async function fetchOverpassStays({ fetchImpl, cityObj, name, country, lat, lon, checkin, checkout, nights, people, kind, split }) {
 if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
 const osmFilter =
  kind === 'hostel' ? 'hostel' :
  kind === 'airbnb' ? 'apartment|guest_house' :
  kind === 'hotel' ? 'hotel' :
  'hostel|apartment|guest_house|hotel';
 const query = `[out:json][timeout:8];(nwr["tourism"~"^(${osmFilter})$"]["name"](around:4600,${lat.toFixed(4)},${lon.toFixed(4)}););out center tags 65;`;
 const endpoints = [
  'https://overpass-api.de/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter'
 ];
 let elements = null;
 for (const ep of endpoints) {
  try {
   const res = await fetchImpl(ep, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'User-Agent': 'DezPelaEuropa-Planner/2.0' },
    body: `data=${encodeURIComponent(query)}`,
    signal: AbortSignal.timeout(8500)
   });
   if (!res.ok) continue;
   const json = await res.json();
   if (Array.isArray(json.elements) && json.elements.length) {
    elements = json.elements;
    break;
   }
  } catch { /* try next mirror */ }
 }
 if (!elements?.length) return [];

 const est = stayEstimatesFor(cityObj);
 const seen = new Set();
 const scored = [];
 for (const el of elements) {
  const tags = el.tags || {};
  const title = clean(tags['name:pt'] || tags['name:en'] || tags.name, 90);
  if (!title || title.length < 3) continue;
  const normKey = title.toLowerCase();
  if (seen.has(normKey)) continue;
  seen.add(normKey);

  const t = tags.tourism;
  const mappedKind = t === 'hostel' ? 'hostel' : (t === 'apartment' || t === 'guest_house') ? 'airbnb' : 'hotel';
  const stars = Number.parseInt(tags.stars, 10);
  const score =
   (tags.website || tags['contact:website'] ? 4 : 0) +
   (tags.wikidata ? 3 : 0) +
   (Number.isFinite(stars) ? 2 : 0) +
   (tags['addr:street'] || tags['addr:suburb'] ? 2 : 0) +
   (tags.internet_access ? 1 : 0);

  const elLat = el.lat ?? el.center?.lat;
  const elLon = el.lon ?? el.center?.lon;
  const distKm = (Number.isFinite(elLat) && Number.isFinite(elLon))
   ? Math.hypot((elLat - lat) * 111, (elLon - lon) * 111 * Math.cos((lat * Math.PI) / 180))
   : 1.5;

  scored.push({ el, tags, title, mappedKind, stars: Number.isFinite(stars) ? clampNum(stars, 1, 5, 3) : null, score, distKm });
 }

 scored.sort((a, b) => b.score - a.score || a.distKm - b.distKm);

 const buckets = { hostel: [], airbnb: [], hotel: [] };
 for (const item of scored) buckets[item.mappedKind].push(item);
 const picked = kind === 'all'
  ? [...buckets.hostel.slice(0, 5), ...buckets.airbnb.slice(0, 5), ...buckets.hotel.slice(0, 5)]
  : scored.slice(0, 14);

 return picked.map((item) => {
  const { tags, title, mappedKind, stars, distKm } = item;
  const seed = hashSeed(`${title}:${cityObj.id}`);
  const jitter = ((seed % 19) - 9) / 100;
  const starFactor = mappedKind === 'hotel' && stars ? 0.8 + stars * 0.11 : 1;
  const centerFactor = distKm < 1.2 ? 1.06 : distKm > 3.0 ? 0.92 : 1;
  const base = est[mappedKind] ?? est.hostel;
  const splitFactor = mappedKind === 'airbnb' && split ? 1.05 : 1;
  const pricePerPersonNight = Math.max(12, Math.round(base * starFactor * centerFactor * splitFactor * (1 + jitter)));

  const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ');
  const area = tags['addr:suburb'] || tags['addr:quarter'] || tags['addr:district'] || '';
  const distLabel = `${distKm.toFixed(1)} km do centro`;
  const neighborhood = [area || street, distLabel].filter(Boolean).join(' · ');

  const amenities = [];
  if (tags.internet_access && tags.internet_access !== 'no') amenities.push('Wi-Fi');
  if (tags.breakfast && tags.breakfast !== 'no') amenities.push('Pequeno-almoço');
  if (tags.air_conditioning === 'yes') amenities.push('Ar condicionado');
  if (tags.kitchen === 'yes') amenities.push('Cozinha');
  if (tags.bar === 'yes') amenities.push('Zona social');


  const rooms = Math.max(1, Math.ceil(people / 2));
  const unitsLabel =
   mappedKind === 'airbnb'
    ? (split ? `2 apartamentos (${Math.ceil(people / 2)}+${Math.floor(people / 2)} pess.)` : `Apartamento / casa p/ ${people} pess.`)
    : mappedKind === 'hostel'
     ? `Camas / dormitório (${people} pess.)`
     : `${rooms} quarto${rooms > 1 ? 's' : ''} duplo${rooms > 1 ? 's' : ''}`;

  return {
   id: `osm-${mappedKind}-${seed.toString(36)}`,
   title,
   kind: mappedKind,
   badge: mappedKind === 'hostel' ? 'Hostel' : mappedKind === 'airbnb' ? (tags.tourism === 'guest_house' ? 'Guest House' : 'Apartamento') : (stars ? `Hotel ${stars}★` : 'Hotel'),
   neighborhood,
   rating: null,
   reviews: null,
   amenities: amenities.slice(0, 4),
   image: '',
   pricePerPersonNight,
   totalPersonStay: pricePerPersonNight * nights,
   totalGroupPrice: pricePerPersonNight * nights * people,
   unitsLabel,
   livePrice: false,
   sourceLabel: 'OpenStreetMap · Estimativa agosto',
   website: safeUrl(tags.website || tags['contact:website']),
   url: buildPropertyFallbackUrl({ title, name, country, checkin, checkout, people, kind: mappedKind, split })
  };
 });
}

function buildFallbackTemplates({ cityObj, name, country, checkin, checkout, nights, people, kind, split }) {
 const est = stayEstimatesFor(cityObj);
 const links = buildPlatformLinks({ name, country, checkin, checkout, people });
 const rooms = Math.max(1, Math.ceil(people / 2));
 const templates = [
  {
   id: `tpl-hostel-${cityObj.id}`,
   title: `Hostels para grupos em ${name}`,
   kind: 'hostel',
   badge: 'Hostel · Grupo',
   neighborhood: `Centro de ${name} · Dormitório exclusivo 10 camas ou 6+4`,
   rating: null,
   reviews: null,
   amenities: ['Quartos de grupo', 'Cozinha partilhada', 'Zona social'],
   image: '',
   pricePerPersonNight: est.hostel,
   totalPersonStay: est.hostel * nights,
   totalGroupPrice: est.hostel * nights * people,
   unitsLabel: `${people} camas em dormitório`,
   livePrice: false,
   sourceLabel: 'Referência catálogo',
   url: links.hostelworld
  },
  {
   id: `tpl-airbnb-${cityObj.id}-${split ? 'split' : 'full'}`,
   title: split ? `2× Apartamentos em ${name} (${links.airbnbSplitGuests}+${people - links.airbnbSplitGuests})` : `Apartamento inteiro em ${name}`,
   kind: 'airbnb',
   badge: 'Airbnb / Apartamento',
   neighborhood: `${name} · Mais oferta ao dividir em 2 apartamentos próximos`,
   rating: null,
   reviews: null,
   amenities: ['Cozinha equipada', 'Máquina de lavar', 'Check-in autónomo'],
   image: '',
   pricePerPersonNight: Math.round(est.airbnb * (split ? 1.04 : 1)),
   totalPersonStay: Math.round(est.airbnb * (split ? 1.04 : 1)) * nights,
   totalGroupPrice: Math.round(est.airbnb * (split ? 1.04 : 1)) * nights * people,
   unitsLabel: split ? `2 apartamentos (${links.airbnbSplitGuests} pess. cada)` : `1 apartamento p/ ${people} pess.`,
   livePrice: false,
   sourceLabel: 'Referência catálogo',
   url: split ? links.airbnbSplit : links.airbnbFull
  },
  {
   id: `tpl-hotel-${cityObj.id}`,
   title: `Hotéis 3★ em ${name}`,
   kind: 'hotel',
   badge: 'Hotel 3★',
   neighborhood: `${name} · Quartos duplos ou triplos`,
   rating: null,
   reviews: null,
   amenities: ['Casa de banho privada', 'Receção 24h', 'Bagageira'],
   image: '',
   pricePerPersonNight: est.hotel,
   totalPersonStay: est.hotel * nights,
   totalGroupPrice: est.hotel * nights * people,
   unitsLabel: `${rooms} quartos duplos`,
   livePrice: false,
   sourceLabel: 'Referência catálogo',
   url: links.bookingAll
  }
 ];
 return kind === 'all' ? templates : templates.filter(t => t.kind === kind);
}

export function createAppServer({
 dataDir = process.env.DATA_DIR || path.join(__dirname, 'data'),
 serpApiKey = process.env.SERPAPI_KEY || '',
 groupPassword = process.env.GROUP_PASSWORD || '',
 fetchImpl = globalThis.fetch
} = {}) {
 const storePath = path.join(dataDir, 'group-store.json');
 const cacheDir = path.join(dataDir, 'cache');
 const secretPath = path.join(dataDir, 'session.secret');
 const sseClients = new Set();
 const authRequired = Boolean(String(groupPassword).trim());
 const expectedPassHash = authRequired ? sha256(String(groupPassword).trim()) : null;
 const loginLimiter = createRateLimiter(8, 15 * 60 * 1000);   // 8 failed attempts / 15 min per IP
 const searchLimiter = createRateLimiter(30, 10 * 60 * 1000); // 30 uncached searches / 10 min per IP
 let signingKey = null;
 let writeChain = Promise.resolve();
 let store = null;
 let storeInit = null;

 async function ensureSigningKey() {
  if (signingKey) return signingKey;
  await fs.mkdir(dataDir, { recursive: true });
  let rawSecret;
  try {
   rawSecret = await fs.readFile(secretPath, 'utf8');
  } catch {
   rawSecret = crypto.randomBytes(32).toString('hex');
   await fs.writeFile(secretPath, rawSecret, { encoding: 'utf8', mode: 0o600 });
  }
  signingKey = crypto.createHmac('sha256', rawSecret.trim()).update(`dez-auth:${String(groupPassword).trim()}`).digest();
  return signingKey;
 }

 async function issueSessionToken() {
  const key = await ensureSigningKey();
  const exp = Date.now() + SESSION_TTL_MS;
  const nonce = crypto.randomBytes(12).toString('hex');
  const payload = `${exp}.${nonce}`;
  const sig = crypto.createHmac('sha256', key).update(payload).digest('base64url');
  return `${payload}.${sig}`;
 }

 async function isAuthenticated(req) {
  if (!authRequired) return true;
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (!token) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Date.now() || !/^[0-9a-f]{16,64}$/.test(nonce)) return false;
  const key = await ensureSigningKey();
  const expectedSig = crypto.createHmac('sha256', key).update(`${expStr}.${nonce}`).digest();
  let actualSig;
  try { actualSig = Buffer.from(sig, 'base64url'); } catch { return false; }
  if (actualSig.length !== expectedSig.length) return false;
  return crypto.timingSafeEqual(actualSig, expectedSig);
 }

 async function ensureStore() {
  if (!storeInit) storeInit = initializeStore().catch(err => { storeInit = null; throw err; });
  return storeInit;
 }

 async function initializeStore() {
  await fs.mkdir(cacheDir, { recursive: true });
  try {
   const raw = JSON.parse(await fs.readFile(storePath, 'utf8'));
   store = {
    revision: Number.isInteger(raw.revision) ? raw.revision : 1,
    updatedAt: raw.updatedAt || new Date().toISOString(),
    updatedBy: clean(raw.updatedBy || 'Grupo', 32),
    plan: normalize(raw.plan || preset('balanced')),
    saved: Array.isArray(raw.saved)
     ? raw.saved.map(x => normalizeSavedItem(x)).filter(Boolean)
     : [],
    shortlist: Array.isArray(raw.shortlist)
     ? raw.shortlist.map(x => normalizeShortlistItem(x)).filter(Boolean).slice(0, 160)
     : []
   };
  } catch (error) {
   if (error.code !== 'ENOENT') throw error;
   store = {
    revision: 1,
    updatedAt: new Date().toISOString(),
    updatedBy: 'Grupo',
    plan: normalize(preset('balanced')),
    saved: [],
    shortlist: []
   };
   await persistStore();
  }
  return store;
 }

 function persistStore() {
  const snapshot = JSON.stringify(store, null, 2);
  writeChain = writeChain.then(async () => {
   await fs.mkdir(dataDir, { recursive: true });
   const tmp = `${storePath}.${process.pid}.${Date.now()}.tmp`;
   await fs.writeFile(tmp, snapshot, 'utf8');
   await fs.rename(tmp, storePath);
  }).catch(() => {});
  return writeChain;
 }

 function broadcast(event, payload) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
   try { res.write(msg); } catch { sseClients.delete(res); }
  }
 }

 function sendJson(res, code, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
   'Content-Type': 'application/json; charset=utf-8',
   'Cache-Control': 'no-store',
   'X-Robots-Tag': 'noindex, nofollow',
   ...extraHeaders
  });
  res.end(body);
 }

 async function readBody(req, maxBytes = 300_000) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
   total += chunk.length;
   if (total > maxBytes) throw new Error('Payload too large');
   chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? JSON.parse(text) : {};
 }

 async function handleStaysSearch(req, urlObj, res) {
  const cityId = clean(urlObj.searchParams.get('city') || 'london', 60);
  const catalogCity = CITIES[cityId];
  const name = clean(urlObj.searchParams.get('name') || catalogCity?.name || 'Londres', 60);
  const country = clean(urlObj.searchParams.get('country') || catalogCity?.country || '', 60);
  const lat = urlObj.searchParams.has('lat') && urlObj.searchParams.get('lat') !== ''
   ? Number(urlObj.searchParams.get('lat'))
   : (catalogCity?.lat ?? null);
  const lon = urlObj.searchParams.has('lon') && urlObj.searchParams.get('lon') !== ''
   ? Number(urlObj.searchParams.get('lon'))
   : (catalogCity?.lon ?? null);
  const hostelBase = clampNum(urlObj.searchParams.get('hostel'), 10, 2000, catalogCity?.hostel ?? 42);
  const cityObj = catalogCity ? { ...catalogCity, hostel: hostelBase } : { id: cityId, name, country, lat, lon, hostel: hostelBase };

  const checkin = urlObj.searchParams.get('checkin') ?? '2027-08-12';
  const checkout = urlObj.searchParams.get('checkout') ?? '2027-08-15';
  const validDate = date => /^20\d{2}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  if (!validDate(checkin) || !validDate(checkout) || checkout <= checkin || (Date.parse(checkout)-Date.parse(checkin))/86400000>60) {
   return sendJson(res, 400, { ok: false, error: 'Datas de estadia inválidas.' });
  }
  const nights = nightsBetween(checkin, checkout);
  const people = Math.round(clampNum(urlObj.searchParams.get('people'), 1, 100, 10));
  const kind = ['all', 'hostel', 'airbnb', 'hotel'].includes(urlObj.searchParams.get('kind'))
   ? urlObj.searchParams.get('kind')
   : 'all';
  const split = urlObj.searchParams.get('split') === '1';
  const refresh = urlObj.searchParams.get('refresh') === '1';

  const links = buildPlatformLinks({ name, country, checkin, checkout, people });
  const estimates = stayEstimatesFor(cityObj);
  const modeTier = serpApiKey ? 'serp' : 'osm';
  const cacheKey = crypto
   .createHash('sha1')
   .update(JSON.stringify({ v: 2, modeTier, cityId, name, country, lat, lon, checkin, checkout, people, kind, split, hostelBase }))
   .digest('hex');
  const cacheFile = path.join(cacheDir, `${cacheKey}.json`);

  if (!refresh) {
   try {
    const stat = await fs.stat(cacheFile);
    if (Date.now() - stat.mtimeMs < 24 * 3600 * 1000) {
     const cached = JSON.parse(await fs.readFile(cacheFile, 'utf8'));
     return sendJson(res, 200, { ...cached, cached: true, links, estimates });
    }
   } catch { /* cache miss */ }
  }

  // Rate-limit uncached external API fetches per IP so bots/scripts cannot exhaust quota
  if (!searchLimiter.check(clientIp(req))) {
   return sendJson(res, 429, {
    ok: false,
    error: 'Limite temporário de novas pesquisas atingido. Tenta novamente dentro de alguns minutos.'
   });
  }

  let items = [];
  let provider = 'catalog_fallback';
  let livePricing = false;
  let note = '';

  if (serpApiKey) {
   try {
    items = await fetchSerpApiStays({ serpApiKey, fetchImpl, cityObj, name, country, checkin, checkout, nights, people, kind, split });
    provider = 'serpapi_google_hotels';
    livePricing = items.some(i => i.livePrice);
    note = 'Preços observados via Google Hotels e Vacation Rentals. Valores extrapolados para o grupo não confirmam disponibilidade, capacidade ou taxas finais.';
   } catch (err) {
    note = `Pesquisa ao vivo Google Hotels indisponível (${clean(err?.message, 70)}). A mostrar propriedades reais via OpenStreetMap.`;
   }
  }

  if (!items.length) {
   const osmItems = await fetchOverpassStays({ fetchImpl, cityObj, name, country, lat, lon, checkin, checkout, nights, people, kind, split });
   if (osmItems.length) {
    items = osmItems;
    provider = 'osm_overpass';
    if (!note) {
     note = 'Propriedades reais em ' + name + ' via OpenStreetMap com estimativas calibradas para agosto de 2027. Clica em qualquer alojamento ou plataforma para ver disponibilidade exata.';
    }
   }
  }

  if (!items.length) {
   items = buildFallbackTemplates({ cityObj, name, country, checkin, checkout, nights, people, kind, split });
   provider = 'catalog_fallback';
   if (!note) note = 'Sugestões de planeamento para ' + name + '. Usa os botões diretos para abrir Airbnb, Booking ou Hostelworld.';
  }

  const payload = {
   ok: true,
   provider,
   livePricing,
   cached: false,
   city: cityId,
   name,
   country,
   checkin,
   checkout,
   nights,
   people,
   kind,
   split,
   note,
   estimates,
   links,
   items
  };

  if (provider !== 'catalog_fallback') {
   fs.writeFile(cacheFile, JSON.stringify(payload), 'utf8').catch(() => {});
  }
  return sendJson(res, 200, payload);
 }

 async function serveStatic(pathname, res) {
  if (pathname === '/robots.txt') {
   res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' });
   res.end('User-agent: *\nDisallow: /\n');
   return;
  }
  const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const resolved = path.resolve(DIST_DIR, rel);
  if (!resolved.startsWith(DIST_DIR + path.sep) && resolved !== path.join(DIST_DIR, 'index.html')) {
   res.writeHead(403, { 'X-Robots-Tag': 'noindex, nofollow' });
   res.end('Forbidden');
   return;
  }
  try {
   const data = await fs.readFile(resolved);
   const ext = path.extname(resolved).toLowerCase();
   res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? 'public, max-age=86400' : 'no-cache',
    'X-Robots-Tag': 'noindex, nofollow'
   });
   res.end(data);
  } catch {
   res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' });
   res.end('Not found');
  }
 }

 const server = http.createServer(async (req, res) => {
  try {
   const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
   const { pathname } = urlObj;

   if (pathname === '/api/status' && req.method === 'GET') {
    const authed = await isAuthenticated(req);
    if (authRequired && !authed) {
     return sendJson(res, 200, {
      ok: true,
      mode: 'server',
      authRequired: true,
      authenticated: false
     });
    }
    const s = await ensureStore();
    return sendJson(res, 200, {
     ok: true,
     mode: 'server',
     authRequired,
     authenticated: true,
     livePricing: Boolean(serpApiKey),
     provider: serpApiKey ? 'serpapi_google_hotels' : 'osm_overpass',
     revision: s.revision,
     updatedAt: s.updatedAt,
     updatedBy: s.updatedBy,
     clients: sseClients.size
    });
   }

   if (pathname === '/api/auth/login' && req.method === 'POST') {
    if (!authRequired) return sendJson(res, 200, { ok: true, authenticated: true });
    const ip = clientIp(req);
    if (!loginLimiter.peekAllowed(ip)) {
     return sendJson(res, 429, { ok: false, error: 'Demasiadas tentativas falhadas. Aguarda 15 minutos.' });
    }
    const body = await readBody(req, 16_000);
    const inputHash = sha256(String(body.password ?? '').trim());
    if (!crypto.timingSafeEqual(inputHash, expectedPassHash)) {
     loginLimiter.record(ip);
     return sendJson(res, 401, { ok: false, error: 'Palavra-passe incorreta.' });
    }
    loginLimiter.reset(ip);
    const token = await issueSessionToken();
    const isHttps = req.headers['x-forwarded-proto'] === 'https';
    const cookie = `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}; HttpOnly; SameSite=Lax${isHttps ? '; Secure' : ''}`;
    return sendJson(res, 200, { ok: true, authenticated: true }, { 'Set-Cookie': cookie });
   }

   if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const cookie = `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;
    return sendJson(res, 200, { ok: true, authenticated: false }, { 'Set-Cookie': cookie });
   }

   // Gate all other /api/* endpoints when GROUP_PASSWORD is configured
   if (pathname.startsWith('/api/')) {
    const authed = await isAuthenticated(req);
    if (!authed) {
     return sendJson(res, 401, { ok: false, authRequired: true, error: 'Introduz a palavra-passe do grupo.' });
    }
   }

   if (pathname === '/api/events' && req.method === 'GET') {
    await ensureStore();
    res.writeHead(200, {
     'Content-Type': 'text/event-stream; charset=utf-8',
     'Cache-Control': 'no-cache, no-transform',
     'Connection': 'keep-alive',
     'X-Accel-Buffering': 'no',
     'X-Robots-Tag': 'noindex, nofollow'
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ revision: store.revision, clients: sseClients.size + 1 })}\n\n`);
    sseClients.add(res);
    const heartbeat = setInterval(() => {
     try { res.write(': keepalive\n\n'); } catch { clearInterval(heartbeat); sseClients.delete(res); }
    }, 25000);
    req.on('close', () => {
     clearInterval(heartbeat);
     sseClients.delete(res);
    });
    return;
   }

   if (pathname === '/api/group' && req.method === 'GET') {
    const s = await ensureStore();
    return sendJson(res, 200, { ok: true, ...s, saved: publicSaved(s.saved, req) });
   }

   if (pathname === '/api/group' && req.method === 'PUT') {
    const s = await ensureStore();
    const body = await readBody(req);
    if (!Number.isInteger(body.baseRevision)) return sendJson(res, 428, { ok: false, error: 'Atualiza o planeador antes de guardar.' });
    if (body.baseRevision !== s.revision) return sendJson(res, 409, { ok: false, revision: s.revision, error: 'O plano do grupo foi alterado.' });
    if (!body.plan || typeof body.plan !== 'object' || Array.isArray(body.plan)) return sendJson(res, 400, { ok: false, error: 'Plano inválido.' });
    const author = clean(body.author || 'Grupo', 32) || 'Grupo';
    s.plan = normalize(body.plan);
    // Proposals and votes have independent endpoints; never replace them with a stale snapshot.
    s.revision += 1;
    s.updatedAt = new Date().toISOString();
    s.updatedBy = author;
    await persistStore();
    broadcast('sync', { revision: s.revision, updatedAt: s.updatedAt, updatedBy: s.updatedBy, clientId: clean(body.clientId, 40) });
    return sendJson(res, 200, { ok: true, revision: s.revision, updatedAt: s.updatedAt, updatedBy: s.updatedBy });
   }

   if (pathname === '/api/saved' && req.method === 'POST') {
    const s = await ensureStore();
    const body = await readBody(req);
    const author = clean(body.author || body.item?.author || 'Grupo', 32) || 'Grupo';
    const item = normalizeSavedItem(body.item, author);
    if (!item) return sendJson(res, 400, { ok: false, error: 'Dados do plano inválidos.' });
    const ownerHash = proposalOwnerHash(req);
    if (!ownerHash) return sendJson(res, 400, { ok: false, error: 'Atualiza a página para guardar uma proposta com propriedade protegida.' });
    if (s.saved.some(x => x.id === item.id)) return sendJson(res, 409, { ok: false, error: 'Já existe uma proposta com este identificador. Guarda uma nova cópia.' });
    if (s.saved.length >= 60) return sendJson(res, 409, { ok: false, error: 'O grupo atingiu o limite de 60 propostas. Pede a um autor para remover uma proposta sua.' });
    item.ownerHash = ownerHash; // Never trust a client-supplied hash.
    if (!item.votes.length && author) item.votes = [author];
    s.saved.unshift(item);
    s.revision += 1;
    s.updatedAt = new Date().toISOString();
    s.updatedBy = author;
    await persistStore();
    broadcast('sync', { revision: s.revision, updatedAt: s.updatedAt, updatedBy: s.updatedBy, clientId: clean(body.clientId, 40) });
    return sendJson(res, 200, { ok: true, revision: s.revision, saved: publicSaved(s.saved, req) });
   }

   if (pathname === '/api/saved/vote' && req.method === 'POST') {
    const s = await ensureStore();
    const body = await readBody(req);
    const id = clean(body.id, 48);
    const author = clean(body.author || 'Amigo', 32) || 'Amigo';
    const target = s.saved.find(x => x.id === id);
    if (!target) return sendJson(res, 404, { ok: false, error: 'Plano não encontrado.' });
    if (target.votes.includes(author)) target.votes = target.votes.filter(v => v !== author);
    else target.votes.push(author);
    s.revision += 1;
    s.updatedAt = new Date().toISOString();
    s.updatedBy = author;
    await persistStore();
    broadcast('sync', { revision: s.revision, updatedAt: s.updatedAt, updatedBy: s.updatedBy, clientId: clean(body.clientId, 40) });
    return sendJson(res, 200, { ok: true, revision: s.revision, saved: publicSaved(s.saved, req) });
   }

   if (pathname.startsWith('/api/saved/') && req.method === 'DELETE') {
    const s = await ensureStore();
    const id = clean(decodeURIComponent(pathname.slice('/api/saved/'.length)), 48);
    const target = s.saved.find(x => x.id === id);
    if (!target) return sendJson(res, 404, { ok: false, error: 'Proposta não encontrada.' });
    if (!ownsProposal(target, proposalOwnerHash(req))) return sendJson(res, 403, { ok: false, error: 'Só o autor, no navegador que publicou a proposta, a pode eliminar.' });
    s.saved = s.saved.filter(x => x.id !== id);
    s.revision += 1;
    s.updatedAt = new Date().toISOString();
    await persistStore();
    broadcast('sync', { revision: s.revision, updatedAt: s.updatedAt, updatedBy: s.updatedBy });
    return sendJson(res, 200, { ok: true, revision: s.revision, saved: publicSaved(s.saved, req) });
   }

   if (pathname === '/api/shortlist' && req.method === 'POST') {
    const s = await ensureStore();
    const body = await readBody(req);
    const author = clean(body.author || 'Grupo', 32) || 'Grupo';
    const item = normalizeShortlistItem(body.item, author);
    if (!item) return sendJson(res, 400, { ok: false, error: 'Dados de alojamento inválidos.' });
    if (!item.votes.length && author) item.votes = [author];
    const existingIdx = s.shortlist.findIndex(x => x.id === item.id || (x.city === item.city && x.title.toLowerCase() === item.title.toLowerCase()));
    if (existingIdx >= 0) {
     const prev = s.shortlist[existingIdx];
     s.shortlist[existingIdx] = { ...item, id: prev.id, votes: [...new Set([...prev.votes, ...item.votes])] };
    } else {
     s.shortlist.unshift(item);
     s.shortlist = s.shortlist.slice(0, 160);
    }
    s.revision += 1;
    s.updatedAt = new Date().toISOString();
    s.updatedBy = author;
    await persistStore();
    broadcast('sync', { revision: s.revision, updatedAt: s.updatedAt, updatedBy: s.updatedBy, clientId: clean(body.clientId, 40) });
    return sendJson(res, 200, { ok: true, revision: s.revision, shortlist: s.shortlist });
   }

   if (pathname === '/api/shortlist/vote' && req.method === 'POST') {
    const s = await ensureStore();
    const body = await readBody(req);
    const id = clean(body.id, 48);
    const author = clean(body.author || 'Amigo', 32) || 'Amigo';
    const target = s.shortlist.find(x => x.id === id);
    if (!target) return sendJson(res, 404, { ok: false, error: 'Opção não encontrada.' });
    if (target.votes.includes(author)) target.votes = target.votes.filter(v => v !== author);
    else target.votes.push(author);
    s.revision += 1;
    s.updatedAt = new Date().toISOString();
    s.updatedBy = author;
    await persistStore();
    broadcast('sync', { revision: s.revision, updatedAt: s.updatedAt, updatedBy: s.updatedBy, clientId: clean(body.clientId, 40) });
    return sendJson(res, 200, { ok: true, revision: s.revision, shortlist: s.shortlist });
   }

   if (pathname.startsWith('/api/shortlist/') && req.method === 'DELETE') {
    const s = await ensureStore();
    const id = clean(decodeURIComponent(pathname.slice('/api/shortlist/'.length)), 48);
    s.shortlist = s.shortlist.filter(x => x.id !== id);
    s.revision += 1;
    s.updatedAt = new Date().toISOString();
    await persistStore();
    broadcast('sync', { revision: s.revision, updatedAt: s.updatedAt, updatedBy: s.updatedBy });
    return sendJson(res, 200, { ok: true, revision: s.revision, shortlist: s.shortlist });
   }

   if (pathname === '/api/stays/search' && req.method === 'GET') {
    await ensureStore();
    return await handleStaysSearch(req, urlObj, res);
   }

   if (req.method === 'GET' || req.method === 'HEAD') {
    return await serveStatic(pathname, res);
   }

   sendJson(res, 405, { ok: false, error: 'Method not allowed' });
  } catch (err) {
   sendJson(res, 500, { ok: false, error: clean(err?.message || 'Erro interno', 120) });
  }
 });

 return { server, ensureStore };
}

// Start HTTP server when executed directly (`node server.mjs`)
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
 const port = Number(process.env.PORT) || 8000;
 const host = process.env.HOST || '0.0.0.0';
 const { server } = createAppServer();
 server.listen(port, host, () => {
  const mode = process.env.SERPAPI_KEY
   ? 'Google Hotels & Vacation Rentals (SERPAPI_KEY ativa)'
   : 'OpenStreetMap Overpass + Links diretos (sem chave API)';
  const authNote = String(process.env.GROUP_PASSWORD || '').trim()
   ? 'Ativa (GROUP_PASSWORD configurada · sessão 60 dias)'
   : 'DESATIVADA (define GROUP_PASSWORD no .env para bloquear bots)';
  console.log(`Dez pela Europa a correr em http://localhost:${port}`);
  console.log(`Pesquisa de alojamentos: ${mode}`);
  console.log(`Proteção por palavra-passe: ${authNote}`);
 });
}

