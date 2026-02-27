/**
 * BOREALIS DATA PROXY — Caching Proxy for Government Data Feeds
 *
 * Solves:
 *   1. API keys hidden server-side (FIRMS MAP_KEY, EIA, AISStream)
 *   2. CORS bypass — browser never touches gov endpoints directly
 *   3. In-memory cache — FIRMS cached 5 min, AQHI 10 min, etc.
 *   4. Rate-limit protection — one server fetch serves every visitor
 *   5. Data normalisation — consistent JSON responses
 *
 * Routes (mounted at /api/data):
 *   GET  /firms/hotspots?sensor=&days=&bbox=
 *   GET  /firms/perimeters?sensor=&range=
 *   GET  /firms/status
 *   POST /firms/refresh               ← bulk-fetch all 5 sensors
 *   GET  /aqhi
 *   GET  /eia/grid?region=
 *   GET  /proxy?url=                  ← generic CORS proxy (allowlisted)
 *   GET  /snapshot                    ← live data summary for AI context
 *   GET  /cache/stats
 */

const express = require('express');
const router  = express.Router();

// ─── Configuration ──────────────────────────────────────
const FIRMS_KEY  = process.env.NASA_FIRMS_MAP_KEY;
const EIA_KEY    = process.env.EIA_API_KEY || '';
const FIRMS_BASE = 'https://firms.modaps.eosdis.nasa.gov';

const DEFAULT_BBOX = '-170,14,-49,79';          // NA tri-national

const VALID_SENSORS = [
  'VIIRS_SNPP_NRT', 'VIIRS_NOAA20_NRT', 'VIIRS_NOAA21_NRT',
  'MODIS_NRT', 'LANDSAT_NRT'
];

// ─── In-Memory Cache ────────────────────────────────────
const cache = new Map();

const TTL = {
  firms_hotspots:   5 * 60_000,      // 5 min  (satellite passes ~12 h)
  firms_perimeters: 10 * 60_000,     // 10 min
  firms_status:     2 * 60_000,      // 2 min
  aqhi:             10 * 60_000,     // 10 min  (hourly data)
  eia:              15 * 60_000,     // 15 min
  generic:          5 * 60_000,      // 5 min default for proxy
};

function cacheGet(key) {
  const e = cache.get(key);
  if (!e) return null;
  if (Date.now() - e.ts > e.ttl) { cache.delete(key); return null; }
  return e.data;
}

function cacheSet(key, data, ttl) {
  cache.set(key, { data, ts: Date.now(), ttl });
  // Lazy eviction when map grows
  if (cache.size > 500) {
    const now = Date.now();
    for (const [k, v] of cache) {
      if (now - v.ts > v.ttl) cache.delete(k);
    }
  }
}

function getCacheStats() {
  let active = 0, expired = 0;
  const now = Date.now();
  for (const [, v] of cache) {
    (now - v.ts > v.ttl) ? expired++ : active++;
  }
  return { active, expired, total: cache.size };
}

// ─── FIRMS Transaction Counter ──────────────────────────
let firmsTx = { count: 0, windowStart: Date.now() };

function trackTx() {
  const now = Date.now();
  if (now - firmsTx.windowStart > 10 * 60_000) {     // 10-min rolling window
    firmsTx = { count: 0, windowStart: now };
  }
  firmsTx.count++;
  return firmsTx;
}

// ─── Fetch with timeout ─────────────────────────────────
async function safeFetch(url, opts = {}, ms = 30_000) {
  const ac = new AbortController();
  const t  = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ac.signal }); }
  finally { clearTimeout(t); }
}


// ═════════════════════════════════════════════════════════
//  FIRMS HOTSPOTS — CSV → JSON, cached 5 min
// ═════════════════════════════════════════════════════════

router.get('/firms/hotspots', async (req, res) => {
  try {
    const sensor = req.query.sensor || 'VIIRS_SNPP_NRT';
    const days   = Math.min(parseInt(req.query.days) || 1, 10);
    const bbox   = req.query.bbox || DEFAULT_BBOX;

    if (!VALID_SENSORS.includes(sensor))
      return res.status(400).json({ error: `Invalid sensor. Valid: ${VALID_SENSORS.join(', ')}` });

    const ck = `firms_hs_${sensor}_${days}_${bbox}`;
    const hit = cacheGet(ck);
    if (hit) return res.json({ ...hit, cached: true });

    const url = `${FIRMS_BASE}/api/area/csv/${FIRMS_KEY}/${sensor}/world/${days}/${bbox}`;
    trackTx();

    const r = await safeFetch(url);
    if (!r.ok) throw new Error(`FIRMS ${r.status}: ${await r.text()}`);

    const hotspots = parseCSV(await r.text());
    const result = { sensor, days, bbox, count: hotspots.length, hotspots,
                     fetched_at: new Date().toISOString(), firms_tx: firmsTx.count };

    cacheSet(ck, result, TTL.firms_hotspots);
    console.log(`[FIRMS] ${sensor} ${days}d → ${hotspots.length} hotspots  (TX ${firmsTx.count})`);
    res.json({ ...result, cached: false });
  } catch (err) {
    console.error('[FIRMS hotspots]', err.message);
    res.status(502).json({ error: 'FIRMS hotspot fetch failed', detail: err.message });
  }
});


// ═════════════════════════════════════════════════════════
//  FIRMS PERIMETERS — raw KML pass-through, cached 10 min
// ═════════════════════════════════════════════════════════

router.get('/firms/perimeters', async (req, res) => {
  try {
    const sensor = req.query.sensor || 'VIIRS_SNPP_NRT';
    const range  = req.query.range  || '24h';

    const ck  = `firms_perim_${sensor}_${range}`;
    const hit = cacheGet(ck);
    if (hit) return res.json({ ...hit, cached: true });

    const url = `${FIRMS_BASE}/api/kml/${FIRMS_KEY}/${sensor}`;
    trackTx();

    const r = await safeFetch(url);
    if (!r.ok) throw new Error(`FIRMS KML ${r.status}`);

    const kml = await r.text();
    const result = { sensor, range, kml,
                     fetched_at: new Date().toISOString(), firms_tx: firmsTx.count };

    cacheSet(ck, result, TTL.firms_perimeters);
    res.json({ ...result, cached: false });
  } catch (err) {
    console.error('[FIRMS perimeters]', err.message);
    res.status(502).json({ error: 'FIRMS perimeter fetch failed', detail: err.message });
  }
});


// ═════════════════════════════════════════════════════════
//  FIRMS STATUS + AVAILABILITY + GAPS — 3 calls, cached 2 min
// ═════════════════════════════════════════════════════════

router.get('/firms/status', async (req, res) => {
  try {
    const ck  = 'firms_status';
    const hit = cacheGet(ck);
    if (hit) return res.json({ ...hit, cached: true });

    const [ks, av, gap] = await Promise.allSettled([
      safeFetch(`${FIRMS_BASE}/mapkey/status/${FIRMS_KEY}`).then(r => r.json()),
      safeFetch(`${FIRMS_BASE}/api/data_availability/${FIRMS_KEY}`).then(r => r.json()),
      safeFetch(`${FIRMS_BASE}/api/missing_data/${FIRMS_KEY}`).then(r => r.json()),
    ]);
    trackTx(); trackTx(); trackTx();

    const result = {
      key_status:   ks.status  === 'fulfilled' ? ks.value  : null,
      availability: av.status  === 'fulfilled' ? av.value  : null,
      missing_data: gap.status === 'fulfilled' ? gap.value : null,
      firms_tx: firmsTx.count,
      fetched_at: new Date().toISOString()
    };

    cacheSet(ck, result, TTL.firms_status);
    res.json({ ...result, cached: false });
  } catch (err) {
    console.error('[FIRMS status]', err.message);
    res.status(502).json({ error: 'FIRMS status fetch failed', detail: err.message });
  }
});


// ═════════════════════════════════════════════════════════
//  FIRMS BULK REFRESH — all 5 sensors in parallel
// ═════════════════════════════════════════════════════════

router.post('/firms/refresh', async (req, res) => {
  try {
    const days = Math.min(parseInt(req.query.days) || 1, 3);
    const bbox = req.query.bbox || DEFAULT_BBOX;

    console.log(`[FIRMS] Bulk refresh: ${VALID_SENSORS.length} sensors, ${days}d …`);

    const results = await Promise.allSettled(
      VALID_SENSORS.map(async sensor => {
        const url = `${FIRMS_BASE}/api/area/csv/${FIRMS_KEY}/${sensor}/world/${days}/${bbox}`;
        trackTx();
        const r = await safeFetch(url);
        if (!r.ok) throw new Error(`${sensor}: HTTP ${r.status}`);
        const hotspots = parseCSV(await r.text());
        const data = { sensor, days, bbox, count: hotspots.length, hotspots,
                       fetched_at: new Date().toISOString() };
        cacheSet(`firms_hs_${sensor}_${days}_${bbox}`, data, TTL.firms_hotspots);
        return { sensor, count: hotspots.length };
      })
    );

    const summary = results.map((r, i) => ({
      sensor: VALID_SENSORS[i],
      status: r.status,
      count:  r.status === 'fulfilled' ? r.value.count : 0,
      error:  r.status === 'rejected'  ? r.reason.message : undefined
    }));

    const total = summary.reduce((s, x) => s + (x.count || 0), 0);
    console.log(`[FIRMS] Bulk done → ${total} hotspots  (TX ${firmsTx.count})`);

    res.json({ refreshed: true, total_hotspots: total, sensors: summary, firms_tx: firmsTx.count });
  } catch (err) {
    console.error('[FIRMS refresh]', err.message);
    res.status(502).json({ error: 'Bulk refresh failed', detail: err.message });
  }
});


// ═════════════════════════════════════════════════════════
//  ECCC AQHI — GeoJSON from OGC API, cached 10 min
// ═════════════════════════════════════════════════════════

router.get('/aqhi', async (req, res) => {
  try {
    const ck  = 'eccc_aqhi';
    const hit = cacheGet(ck);
    if (hit) return res.json({ ...hit, cached: true });

    const url = 'https://api.weather.gc.ca/collections/aqhi-observations-realtime/items'
              + '?f=json&limit=500&sortby=-latest_aqhi_observation_datetime&lang=en';
    const r = await safeFetch(url);
    if (!r.ok) throw new Error(`AQHI ${r.status}`);

    const geojson = await r.json();
    const result  = { type: 'aqhi', count: geojson.features?.length || 0,
                      geojson, fetched_at: new Date().toISOString() };

    cacheSet(ck, result, TTL.aqhi);
    console.log(`[AQHI] ${result.count} stations`);
    res.json({ ...result, cached: false });
  } catch (err) {
    console.error('[AQHI]', err.message);
    res.status(502).json({ error: 'AQHI fetch failed', detail: err.message });
  }
});


// ═════════════════════════════════════════════════════════
//  EIA GRID — US Energy grid demand, cached 15 min
// ═════════════════════════════════════════════════════════

router.get('/eia/grid', async (req, res) => {
  try {
    if (!EIA_KEY) return res.status(501).json({ error: 'EIA_API_KEY not configured' });

    const region = req.query.region || 'US48';
    const ck  = `eia_${region}`;
    const hit = cacheGet(ck);
    if (hit) return res.json({ ...hit, cached: true });

    const url = `https://api.eia.gov/v2/electricity/rto/region-data/data/`
              + `?api_key=${EIA_KEY}&frequency=hourly&data[0]=value`
              + `&facets[respondent][]=${region}`
              + `&sort[0][column]=period&sort[0][direction]=desc&length=24`;
    const r = await safeFetch(url);
    if (!r.ok) throw new Error(`EIA ${r.status}`);

    const body   = await r.json();
    const result = { type: 'eia_grid', region, data: body.response?.data || [],
                     fetched_at: new Date().toISOString() };

    cacheSet(ck, result, TTL.eia);
    res.json({ ...result, cached: false });
  } catch (err) {
    console.error('[EIA]', err.message);
    res.status(502).json({ error: 'EIA fetch failed', detail: err.message });
  }
});


// ═════════════════════════════════════════════════════════
//  GENERIC CORS PROXY — domain-allowlisted
// ═════════════════════════════════════════════════════════

const PROXY_ALLOW = new Set([
  'geo.weather.gc.ca',
  'api.weather.gc.ca',
  'gibs.earthdata.nasa.gov',
  'digital.weather.gov',
  'mapservices.weather.noaa.gov',
  'geo.statcan.gc.ca',
  'tigerweb.geo.census.gov',
  'firms.modaps.eosdis.nasa.gov',
  'services.arcgisonline.com',
  'api.ransomware.live',
  'www.cisa.gov',
  'api.first.org',
  'api.github.com',
  'mesonet.agron.iastate.edu',          // IEM lightning
  'api.weather.gc.ca',
  'dd.weather.gc.ca',                   // ECCC datamart
]);

router.get('/proxy', async (req, res) => {
  try {
    const target = req.query.url;
    if (!target) return res.status(400).json({ error: '?url= parameter required' });

    let parsed;
    try { parsed = new URL(target); }
    catch { return res.status(400).json({ error: 'Invalid URL' }); }

    if (!PROXY_ALLOW.has(parsed.hostname))
      return res.status(403).json({ error: `Domain not allowed: ${parsed.hostname}` });

    const ck  = `px_${target}`;
    const hit = cacheGet(ck);
    if (hit) { res.set('Content-Type', hit.ct || 'application/octet-stream'); return res.send(hit.body); }

    const r = await safeFetch(target, {}, 15_000);
    if (!r.ok) throw new Error(`Upstream ${r.status}`);

    const ct   = r.headers.get('content-type') || 'application/octet-stream';
    const body = await r.text();
    cacheSet(ck, { body, ct }, TTL.generic);

    res.set('Content-Type', ct);
    res.send(body);
  } catch (err) {
    console.error('[Proxy]', err.message);
    res.status(502).json({ error: 'Proxy failed', detail: err.message });
  }
});


// ═════════════════════════════════════════════════════════
//  DATA SNAPSHOT — aggregated summary for AI copilot context
// ═════════════════════════════════════════════════════════

function buildDataSnapshot() {
  const snap = { generated_at: new Date().toISOString(), firms: {}, aqhi: null,
                 total_hotspots: 0, high_confidence_hotspots: 0,
                 firms_tx: firmsTx, summary: '' };

  let total = 0, highConf = 0;

  for (const [key, entry] of cache) {
    if (!key.startsWith('firms_hs_')) continue;
    if (Date.now() - entry.ts > entry.ttl) continue;
    const d = entry.data;
    total += d.count;
    snap.firms[d.sensor] = { count: d.count, days: d.days, fetched_at: d.fetched_at };

    if (d.hotspots) {
      for (const h of d.hotspots) {
        if (h.confidence === 'high' || h.confidence === 'h' || +h.confidence >= 80)
          highConf++;
      }
    }
  }

  // AQHI
  const aqhi = cacheGet('eccc_aqhi');
  if (aqhi) {
    const feats = aqhi.geojson?.features || [];
    const bad   = feats.filter(f => (f.properties?.latest_aqhi_observation || 0) >= 7);
    snap.aqhi = {
      stations: feats.length,
      high_risk_count: bad.length,
      high_risk_locations: bad.slice(0, 5).map(f => ({
        name: f.properties?.location_name_en,
        aqhi: f.properties?.latest_aqhi_observation
      }))
    };
  }

  snap.total_hotspots = total;
  snap.high_confidence_hotspots = highConf;

  const parts = [];
  if (total)                    parts.push(`${total} fire hotspots detected (${highConf} high-confidence)`);
  if (snap.aqhi?.high_risk_count) parts.push(`${snap.aqhi.high_risk_count} AQHI stations at 7+`);
  snap.summary = parts.length ? parts.join('. ') + '.' : 'No fire or AQ data cached yet.';

  return snap;
}

router.get('/snapshot', (_req, res) => res.json(buildDataSnapshot()));


// ═════════════════════════════════════════════════════════
//  CACHE STATS
// ═════════════════════════════════════════════════════════

router.get('/cache/stats', (_req, res) => {
  res.json({ ...getCacheStats(), firms_transactions: firmsTx, ttl_config: TTL });
});


// ═════════════════════════════════════════════════════════
//  CSV Parser  (FIRMS CSV → array of objects)
// ═════════════════════════════════════════════════════════

const NUMERIC_FIELDS = new Set([
  'latitude','longitude','brightness','bright_ti4','bright_ti5',
  'frp','scan','track','confidence'
]);

function parseCSV(csv) {
  const lines = csv.trim().split('\n');
  if (lines.length < 2) return [];
  const hdr = lines[0].split(',').map(h => h.trim());
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = lines[i].split(',');
    if (vals.length !== hdr.length) continue;
    const rec = {};
    for (let j = 0; j < hdr.length; j++) {
      const v = vals[j]?.trim();
      rec[hdr[j]] = NUMERIC_FIELDS.has(hdr[j]) ? (parseFloat(v) || 0) : v;
    }
    out.push(rec);
  }
  return out;
}


// ═════════════════════════════════════════════════════════
//  EXPORTS
// ═════════════════════════════════════════════════════════

module.exports = {
  router,
  getCacheStats,
  buildDataSnapshot,
};
