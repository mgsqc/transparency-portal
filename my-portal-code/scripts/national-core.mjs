/**
 * Builds the national map's data: region shapes, every city's location, and
 * each region's and city's 2027 budget figures.
 *
 * Plain JavaScript with no imports, so the same file runs in Node
 * (scripts/build-map-data.mjs) and in a browser. Pass it a `fetch`.
 *
 * - Shapes: open PSGC boundaries from github.com/faeldon/philippines-json-maps
 *   (MIT), simplified and projected to SVG paths.
 * - A region's figures: every 2027 project whose region is that region.
 * - A city's figures: the same search its city page runs (projects whose title
 *   names the city, kept to its region or with no region given), so the map and
 *   the city page always agree.
 */

export const GEO = 'https://raw.githubusercontent.com/faeldon/philippines-json-maps/master/latest/geojson';
export const API = 'https://budget.bettergov.ph/api/v1/hgab/2027';
const DATASETS = ['dpwh', 'fmr', 'hfep', 'nia'];

/** Big projects paid for by foreign loans. Same as FOREIGN_LOAN in src/lib/scope.ts: keep in step. */
const FOREIGN_LOAN = /\bloan\b|jica|\badb\b|aiib|ibrd|kedcf|financing facility|government financing|world bank/i;
/** The DPWH main office lists these under Metro Manila wherever they are built: they have no one region. */
const isForeign = (r) => /central office/i.test(r.office ?? '') && FOREIGN_LOAN.test(r.title);
const regionOf = (r) => (isForeign(r) ? null : r.region_key);
const PAGE = 200;

/** PSGC region code → the budget API's region key, and a name for residents. */
const REGIONS = {
  100000000: ['I', 'Ilocos Region'],
  200000000: ['II', 'Cagayan Valley'],
  300000000: ['III', 'Central Luzon'],
  400000000: ['IV-A', 'CALABARZON'],
  500000000: ['V', 'Bicol Region'],
  600000000: ['VI', 'Western Visayas'],
  700000000: ['VII', 'Central Visayas'],
  800000000: ['VIII', 'Eastern Visayas'],
  900000000: ['IX', 'Zamboanga Peninsula'],
  1000000000: ['X', 'Northern Mindanao'],
  1100000000: ['XI', 'Davao Region'],
  1200000000: ['XII', 'SOCCSKSARGEN'],
  1300000000: ['NCR', 'Metro Manila'],
  1400000000: ['CAR', 'Cordillera'],
  1600000000: ['XIII', 'Caraga'],
  1700000000: ['MIMAROPA', 'MIMAROPA'],
  1800000000: ['NIR', 'Negros Island Region'],
  1900000000: ['BARMM', 'Bangsamoro (BARMM)'],
};

// ---------------------------------------------------------------------------
// Projection: Mercator, 100 units per degree of longitude, north at the top.
// ---------------------------------------------------------------------------
const LON0 = 116.6, LAT_TOP = 21.4, LAT_BOTTOM = 4.4, S = 100;
const mercY = (lat) => (Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;
const px = (lon) => (lon - LON0) * S;
const py = (lat) => (mercY(LAT_TOP) - mercY(lat)) * S;
export const VIEW = { width: Math.round(px(127.0)), height: Math.round(py(LAT_BOTTOM)) };

const r1 = (n) => Math.round(n * 10) / 10;
const r5 = (n) => Math.round(n * 1e5) / 1e5;

/** Douglas–Peucker on projected points. */
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, len = dx * dx + dy * dy || 1;
    let worst = -1, at = -1;
    for (let i = a + 1; i < b; i++) {
      const [x, y] = pts[i];
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len));
      const ex = ax + t * dx - x, ey = ay + t * dy - y;
      const d = ex * ex + ey * ey;
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > t2) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const ringArea = (pts) => {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] + pts[i][0]) * (pts[j][1] - pts[i][1]);
  return Math.abs(a / 2);
};
const polygonsOf = (geom) => (geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []);

/** A feature as one SVG path: small islets dropped, the rest simplified. */
function pathOf(geom, tol, minArea) {
  const rings = [];
  for (const poly of polygonsOf(geom)) {
    const outer = poly[0].map(([lon, lat]) => [px(lon), py(lat)]);
    rings.push({ pts: outer, area: ringArea(outer) });
  }
  rings.sort((a, b) => b.area - a.area);
  const out = [];
  rings.forEach((r, i) => {
    if (i > 0 && r.area < minArea) return;
    const s = simplify(r.pts, tol);
    if (s.length < 4) return;
    out.push('M' + s.map(([x, y]) => `${r1(x)},${r1(y)}`).join('L') + 'Z');
  });
  return out.join('');
}

/** Bounds in degrees and a centre (the largest polygon's centroid) for a feature. */
function placeOf(geom) {
  let s = 90, n = -90, w = 180, e = -180, best = null, bestArea = -1;
  for (const poly of polygonsOf(geom)) {
    const ring = poly[0];
    for (const [lon, lat] of ring) { s = Math.min(s, lat); n = Math.max(n, lat); w = Math.min(w, lon); e = Math.max(e, lon); }
    let a = 0, cx = 0, cy = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
      a += f; cx += (ring[j][0] + ring[i][0]) * f; cy += (ring[j][1] + ring[i][1]) * f;
    }
    if (Math.abs(a) > bestArea) { bestArea = Math.abs(a); best = a ? [cy / (3 * a), cx / (3 * a)] : [(s + n) / 2, (w + e) / 2]; }
  }
  return { bounds: [r5(s), r5(n), r5(w), r5(e)], center: best ? [r5(best[0]), r5(best[1])] : [r5((s + n) / 2), r5((w + e) / 2)] };
}

// ---------------------------------------------------------------------------
// Names and searches
// ---------------------------------------------------------------------------

const SMALL = new Set(['de', 'del', 'la', 'las', 'los', 'ng', 'of']);
/** "Cagayan De Oro" → "Cagayan de Oro". */
const tidy = (s) => s.split(' ').map((w, i) => (i > 0 && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w)).join(' ');

export function slugify(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** Where the search must say "City" so it does not pick up a province or town of the same name. */
const KEEP_CITY_WORD = new Set(['Quezon City', 'Batangas City', 'Tuguegarao City', 'Danao City', 'Ormoc City', 'San Jose City', 'Mabalacat City']);

/**
 * A city's name for readers and its search. "City of Davao" → "Davao", searched
 * as "Davao City" because Davao is also in province names; "City of
 * Mandaluyong" → "Mandaluyong".
 */
export function cityNames(raw, provinceNames, lguNamesInRegion) {
  let base = raw;
  if (/^Island Garden City of /i.test(raw)) base = raw.replace(/^Island Garden City of /i, '');
  else if (/^Science City of /i.test(raw)) base = raw.replace(/^Science City of /i, '');
  else if (/^City of /i.test(raw)) base = raw.replace(/^City of /i, '');
  base = tidy(base);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** Titles must say "X City" or "City of X", not just both words somewhere. */
  const phrase = (x) => `\\b(?:${esc(x)} City|City of ${esc(x)})\\b`;
  // Manila: "Metro Manila" is in titles across the capital, and Manila East Road runs through Rizal.
  if (base === 'Manila') return { name: 'Manila', q: 'Manila', must: '(?<!Metro )\\bManila\\b(?! East\\b)' };
  if (/ City$/.test(base)) {
    // "Quezon City", "Pasay City": the word City is part of how titles name it, except Pasay.
    const stem = base.replace(/ City$/, '');
    return KEEP_CITY_WORD.has(base) ? { name: base, q: base, must: phrase(stem) } : { name: base, q: stem };
  }
  const words = base.toLowerCase().split(/\s+/);
  const inProvince = provinceNames.some((p) => {
    if (/Not a Province/i.test(p)) return false;
    const pw = p.toLowerCase().split(/[\s,()-]+/);
    return words.every((w) => pw.includes(w));
  });
  const twin = lguNamesInRegion.filter((n) => n.toLowerCase() === base.toLowerCase()).length > 1;
  return inProvince || twin ? { name: base, q: `${base} City`, must: phrase(base) } : { name: base, q: base };
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

async function getJson(fetchFn, url, tries = 3) {
  for (let t = 1; ; t++) {
    try {
      const r = await fetchFn(url);
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return await r.json();
    } catch (e) {
      if (t >= tries) throw e;
      await new Promise((res) => setTimeout(res, 500 * t));
    }
  }
}

/** Every row a project list returns, all pages. */
async function allRows(fetchFn, dataset, params) {
  const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '')).toString();
  const first = await getJson(fetchFn, `${API}/datasets/${dataset}/projects?${qs({ ...params, limit: PAGE, offset: 0 })}`);
  const total = first.data.total;
  const rows = [...first.data.rows];
  const offsets = [];
  for (let o = PAGE; o < total; o += PAGE) offsets.push(o);
  const pages = await pool(offsets, 4, (o) => getJson(fetchFn, `${API}/datasets/${dataset}/projects?${qs({ ...params, limit: PAGE, offset: o })}`));
  for (const p of pages) rows.push(...p.data.rows);
  return { rows, total, meta: first.meta };
}

function tally(rows) {
  const t = { rows: rows.length, house: 0, nep: 0, added: 0, proposed: 0, inHouse: 0 };
  for (const r of rows) {
    t.house += r.house_php ?? 0;
    if (r.house_php != null) t.inHouse++;
    t.nep += r.nep_php ?? 0;
    if (r.bridge_group === 'house_only') t.added++;
    if (r.nep_php != null) t.proposed++;
  }
  return t;
}

/** What a project builds. The same rules as kindOf in src/lib/words.ts: keep the two in step. */
export const KIND_LABELS = {
  road: 'Roads & bridges', flood: 'Flood control & drainage', building: 'Community buildings & courts',
  school: 'Schools & colleges', health: 'Hospitals & health', farm: 'Farm-to-market roads',
  irrigation: 'Irrigation', water: 'Water & sanitation', other: 'Other projects',
};
const KIND_RULES = [
  ['irrigation', null, 'nia'],
  ['farm', null, 'fmr'],
  ['health', null, 'hfep'],
  ['irrigation', /irrigat/i],
  ['farm', /farm[- ]to[- ]market/i],
  ['health', /hospital|health|medical|clinic|infirmary/i],
  ['school', /school|college|universit|classroom|education|learning|academ/i],
  ['road', /bridge|\bbr\./i],
  ['flood', /flood|drainage|pumping|revetment|slope protection|dike|seawall|esteros?|creek|river|channel|desilting|dredg|sabo|detention basin|coastal engineering|retarding|impounding|spillway|breakwater/i],
  ['road', /\broads?\b|street|highway|h-way|flyover|sidewalk|interchange|bypass|\bave(nue)?\b|\bblvd\b|pavement|asphalt|concret|\brd\b|\bk\d{3,4}\b|chainage|\bsta\.?\s*\d|expressway|tollway|viaduct|\broute\b|transport|maharlika|road network|\bjct\b/i],
  ['water', /water (supply|system)|potable|sanitation|septage|sewer/i],
  ['building', /multi[- ]?purpose|covered court|building|center|centre|hall|gym|court|evacuation/i],
];
const PROGRAM_RULES = [
  ['road', /asset preservation|network development|bridge program|road/i],
  ['flood', /flood/i],
  ['building', /building/i],
];
export function kindOf(title, dataset, program) {
  for (const [kind, re, ds] of KIND_RULES) if (ds ? dataset === ds : re.test(title)) return kind;
  for (const [kind, re] of PROGRAM_RULES) if (program && re.test(program)) return kind;
  return 'other';
}

/**
 * Every project with an amount, by kind, biggest first, for the "View all"
 * lists: [title, amount, program, id, region]. Saved as one file per kind
 * (public/data/kinds/<kind>.json) and loaded only when someone asks.
 */
export function kindLists(rows) {
  const out = {};
  for (const r of rows) {
    if (r.house_php == null) continue;
    const k = kindOf(r.title, r.dataset, r.program);
    (out[k] ??= []).push([r.title, r.house_php, r.dataset, r.id, isForeign(r) ? 'FA' : r.region_key ?? '']);
  }
  for (const k of Object.keys(out)) out[k].sort((a, b) => b[1] - a[1]);
  return out;
}

/** The whole country's projects by kind, largest House-approved total first. */
function kindsOf(rows) {
  const by = new Map();
  for (const r of rows) {
    const k = kindOf(r.title, r.dataset, r.program);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(r);
  }
  return [...by.entries()]
    .map(([key, rs]) => ({ key, label: KIND_LABELS[key], totals: tally(rs), top: top(rs, 5) }))
    .sort((a, b) => b.totals.house - a.totals.house);
}


/** The biggest projects by their latest (House-approved) amount. */
const top = (rows, n) => rows
  .filter((r) => r.house_php != null)
  .sort((a, b) => b.house_php - a.house_php)
  .slice(0, n)
  .map((r) => ({ t: r.title, h: r.house_php, n: r.nep_php, g: r.bridge_group, d: r.dataset, id: r.id, r: isForeign(r) ? 'FA' : r.region_key ?? '' }));

// ---------------------------------------------------------------------------
// The build
// ---------------------------------------------------------------------------

export async function buildNational({ fetch: fetchFn = globalThis.fetch, log = () => {} } = {}) {
  // 1. Regions and their shapes.
  log('Loading region boundaries…');
  const country = await getJson(fetchFn, `${GEO}/country/lowres/country.0.001.json`);
  const regionShapes = new Map();
  for (const f of country.features) {
    const code = f.properties.adm1_psgc;
    const place = placeOf(f.geometry);
    const [s, n, w, e] = place.bounds;
    // Finer outlines for small regions, so Metro Manila still looks like itself when zoomed in.
    const size = Math.max(px(e) - px(w), py(s) - py(n));
    const tol = Math.min(0.9, Math.max(0.12, size / 260));
    regionShapes.set(code, { path: pathOf(f.geometry, tol, size > 120 ? 6 : 0.3), place, official: f.properties.adm1_en });
  }

  // 2. Provinces, then every city (and Pateros, Metro Manila's one town).
  log('Loading provinces and cities…');
  const provinces = [];
  await pool([...regionShapes.keys()], 6, async (code) => {
    const g = await getJson(fetchFn, `${GEO}/regions/lowres/provdists-region-${code}.0.001.json`);
    for (const f of g.features) provinces.push({ code: f.properties.adm2_psgc, region: code, name: f.properties.adm2_en });
  });
  const provinceName = new Map(provinces.map((p) => [p.code, p.name.replace(/\s*\(Not a Province\)\s*$/i, '').replace(/^NCR, (City of Manila, )?/, '').trim()]));
  const lgus = [];
  await pool(provinces, 8, async (p) => {
    const g = await getJson(fetchFn, `${GEO}/provdists/lowres/municities-provdist-${p.code}.0.001.json`);
    for (const f of g.features) lgus.push({ p: f.properties, geometry: f.geometry });
  });

  const provinceNames = provinces.map((p) => p.name);
  const cities = [];
  const slugs = new Map();
  for (const { p, geometry } of lgus) {
    const region = REGIONS[p.adm1_psgc];
    if (!region) continue;
    const isCity = p.geo_level === 'City' || (region[0] === 'NCR' && p.geo_level === 'Mun');
    if (!isCity) continue;
    const sameRegion = lgus.filter((x) => x.p.adm1_psgc === p.adm1_psgc).map((x) => x.p.adm3_en.replace(/^(Island Garden |Science )?City of /i, '').replace(/ City$/, ''));
    const { name, q, must } = cityNames(p.adm3_en, provinceNames, sameRegion);
    const province = provinceName.get(p.adm2_psgc) ?? '';
    const place = placeOf(geometry);
    cities.push({
      psgc: p.adm3_psgc, name, official: p.adm3_en, q, ...(must ? { must } : {}), region: region[0], province,
      kind: p.geo_level === 'City' ? 'city' : 'municipality',
      lat: place.center[0], lon: place.center[1], bounds: place.bounds,
      x: r1(px(place.center[1])), y: r1(py(place.center[0])),
    });
    slugs.set(slugify(name), (slugs.get(slugify(name)) ?? 0) + 1);
  }
  // Two cities with one name (San Carlos, Naga, Talisay, San Fernando): add the province.
  for (const c of cities) c.slug = slugs.get(slugify(c.name)) > 1 ? slugify(`${c.name} ${c.province}`) : slugify(c.name);

  // 3. Every 2027 project, for the region totals.
  log('Loading every 2027 project (about 20,000)…');
  const everything = [];
  let meta = null;
  for (const d of DATASETS) {
    const { rows, meta: m } = await allRows(fetchFn, d, {});
    meta ??= m;
    everything.push(...rows);
    log(`  ${d}: ${rows.length}`);
  }
  const byRegion = new Map();
  for (const r of everything) {
    const k = regionOf(r) ?? '';
    if (!byRegion.has(k)) byRegion.set(k, []);
    byRegion.get(k).push(r);
  }

  // 4. Each city: the same search as its city page.
  log(`Searching ${cities.length} cities…`);
  let done = 0;
  await pool(cities, 6, async (c) => {
    const seen = new Map();
    const must = c.must ? new RegExp(c.must, 'i') : null;
    for (const d of DATASETS) {
      const { rows } = await allRows(fetchFn, d, { q: c.q });
      for (const r of rows) {
        if (regionOf(r) != null && regionOf(r) !== c.region) continue;
        if (must && !must.test(r.title)) continue;
        seen.set(`${r.dataset}:${r.id}`, r);
      }
    }
    const rows = [...seen.values()];
    c.totals = tally(rows);
    c.top = top(rows, 5);
    if (++done % 25 === 0) log(`  ${done} of ${cities.length}`);
  });

  const regions = [...regionShapes.entries()].map(([code, s]) => {
    const [key, name] = REGIONS[code];
    const rows = byRegion.get(key) ?? [];
    const [south, north, west, east] = s.place.bounds;
    return {
      key, name, official: s.official, psgc: code, path: s.path,
      box: [r1(px(west)), r1(py(north)), r1(px(east)), r1(py(south))],
      totals: tally(rows),
      top: top(rows, 5),
    };
  });

  return {
    builtAt: new Date().toISOString(),
    dataBuiltAt: meta?.built_at ?? null,
    view: VIEW,
    national: tally(everything),
    kinds: kindsOf(everything),
    // Split off and saved as their own files: see kindLists.
    kindLists: kindLists(everything),
    noRegion: tally(byRegion.get('') ?? []),
    foreign: tally(everything.filter(isForeign)),
    regions,
    cities: cities.sort((a, b) => a.name.localeCompare(b.name)),
  };
}
