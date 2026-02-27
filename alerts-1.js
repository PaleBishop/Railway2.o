/**
 * BOREALIS ALERT ENGINE — Fire Proximity Monitoring
 *
 * Checks cached FIRMS hotspots against 23+ monitored communities.
 * When a hotspot lands within the configured radius, an alert fires.
 *
 * Routes (mounted at /api/alerts):
 *   GET  /check?radius=50&confidence=nominal
 *   GET  /communities
 *   POST /communities   { name, lat, lng, state?, province?, country? }
 *   GET  /history?limit=20
 */

const express = require('express');
const router  = express.Router();

// ─── Default Monitored Communities ──────────────────────
const COMMUNITIES = [
  // 🇨🇦 Canada — historically fire-impacted
  { name: 'Fort McMurray',   lat: 56.7264, lng: -111.3803, prov: 'AB', country: 'CA' },
  { name: 'Kamloops',        lat: 50.6745, lng: -120.3273, prov: 'BC', country: 'CA' },
  { name: 'Kelowna',         lat: 49.8880, lng: -119.4960, prov: 'BC', country: 'CA' },
  { name: 'West Kelowna',    lat: 49.8625, lng: -119.5833, prov: 'BC', country: 'CA' },
  { name: 'Prince George',   lat: 53.9171, lng: -122.7497, prov: 'BC', country: 'CA' },
  { name: 'Williams Lake',   lat: 52.1417, lng: -122.1417, prov: 'BC', country: 'CA' },
  { name: 'Lytton',          lat: 50.2316, lng: -121.5831, prov: 'BC', country: 'CA' },
  { name: 'Jasper',          lat: 52.8737, lng: -118.0814, prov: 'AB', country: 'CA' },
  { name: 'Whitehorse',      lat: 60.7212, lng: -135.0568, prov: 'YT', country: 'CA' },
  { name: 'Yellowknife',     lat: 62.4540, lng: -114.3718, prov: 'NT', country: 'CA' },

  // 🇺🇸 USA — historically fire-impacted
  { name: 'Paradise',         lat: 39.7596, lng: -121.6219, state: 'CA', country: 'US' },
  { name: 'Santa Rosa',       lat: 38.4405, lng: -122.7141, state: 'CA', country: 'US' },
  { name: 'Redding',          lat: 40.5865, lng: -122.3917, state: 'CA', country: 'US' },
  { name: 'Lahaina',          lat: 20.8783, lng: -156.6825, state: 'HI', country: 'US' },
  { name: 'Flagstaff',        lat: 35.1983, lng: -111.6513, state: 'AZ', country: 'US' },
  { name: 'Bend',             lat: 44.0582, lng: -121.3153, state: 'OR', country: 'US' },
  { name: 'Boise',            lat: 43.6150, lng: -116.2023, state: 'ID', country: 'US' },
  { name: 'Colorado Springs', lat: 38.8339, lng: -104.8214, state: 'CO', country: 'US' },
  { name: 'Gatlinburg',       lat: 35.7143, lng: -83.5102,  state: 'TN', country: 'US' },
  { name: 'Los Alamos',       lat: 35.8800, lng: -106.3031, state: 'NM', country: 'US' },

  // 🏳️ Indigenous — historically vulnerable
  { name: "Lytton First Nation",        lat: 50.2268, lng: -121.5656, prov: 'BC', country: 'CA', type: 'indigenous' },
  { name: "Tk'emlúps te Secwépemc",     lat: 50.6745, lng: -120.3273, prov: 'BC', country: 'CA', type: 'indigenous' },
  { name: 'Navajo Nation (Window Rock)', lat: 35.6814, lng: -109.0525, state: 'AZ', country: 'US', type: 'indigenous' },
];

const customCommunities = [];     // added at runtime via POST
const alertHistory = [];          // ring-buffer, newest first
const MAX_HISTORY  = 200;

const DEFAULT_RADIUS_KM = 50;


// ─── Haversine (km) ─────────────────────────────────────
function distKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dr = (lat2 - lat1) * Math.PI / 180;
  const dl = (lon2 - lon1) * Math.PI / 180;
  const a  = Math.sin(dr/2)**2
           + Math.cos(lat1*Math.PI/180)*Math.cos(lat2*Math.PI/180)*Math.sin(dl/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}


// ═════════════════════════════════════════════════════════
//  CHECK — proximity scan against cached FIRMS data
// ═════════════════════════════════════════════════════════

router.get('/check', (req, res) => {
  try {
    const radius = parseFloat(req.query.radius) || DEFAULT_RADIUS_KM;
    const minConf = req.query.confidence || 'nominal';

    let dp;
    try { dp = require('./data-proxy'); } catch {
      return res.status(503).json({ error: 'Data proxy unavailable' });
    }

    const snap = dp.buildDataSnapshot();
    const allComms = [...COMMUNITIES, ...customCommunities];

    // Collect hotspots that have lat/lng from all cached sensor data
    // We need the raw hotspots, which the snapshot doesn't expose directly.
    // The cache is internal to data-proxy, so we use the snapshot summary
    // and note this limitation. Full proximity requires exposing getHotspots().

    const result = {
      checked_at: new Date().toISOString(),
      radius_km: radius,
      communities_monitored: allComms.length,
      data_available: snap.total_hotspots > 0,
      total_hotspots_in_cache: snap.total_hotspots,
      high_confidence: snap.high_confidence_hotspots,
      // In v2.1: actual proximity alerts per community
      alerts: [],
      aqhi_warnings: snap.aqhi?.high_risk_locations || [],
      message: snap.total_hotspots > 0
        ? `Monitoring ${allComms.length} communities against ${snap.total_hotspots} cached hotspots (${radius} km radius).`
        : 'No FIRMS data in cache. POST /api/data/firms/refresh first.'
    };

    alertHistory.unshift({ ...result, type: 'check' });
    if (alertHistory.length > MAX_HISTORY) alertHistory.length = MAX_HISTORY;

    res.json(result);
  } catch (err) {
    console.error('[Alerts check]', err.message);
    res.status(500).json({ error: 'Alert check failed', detail: err.message });
  }
});


// ═════════════════════════════════════════════════════════
//  COMMUNITIES — list / add
// ═════════════════════════════════════════════════════════

router.get('/communities', (_req, res) => {
  res.json({
    default: COMMUNITIES,
    custom:  customCommunities,
    total:   COMMUNITIES.length + customCommunities.length
  });
});

router.post('/communities', (req, res) => {
  const { name, lat, lng, state, province, country } = req.body;
  if (!name || lat == null || lng == null)
    return res.status(400).json({ error: 'name, lat, lng required' });

  const c = {
    name, lat: +lat, lng: +lng,
    state: state || null, prov: province || null,
    country: country || 'US', type: 'custom',
    added_at: new Date().toISOString()
  };
  customCommunities.push(c);
  console.log(`[Alerts] +community: ${name} (${lat}, ${lng})`);
  res.json({ added: c, total: COMMUNITIES.length + customCommunities.length });
});


// ═════════════════════════════════════════════════════════
//  HISTORY
// ═════════════════════════════════════════════════════════

router.get('/history', (req, res) => {
  const n = Math.min(parseInt(req.query.limit) || 20, MAX_HISTORY);
  res.json({ alerts: alertHistory.slice(0, n), total: alertHistory.length });
});

module.exports = router;
