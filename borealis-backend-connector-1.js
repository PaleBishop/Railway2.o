/**
 * BOREALIS BACKEND CONNECTOR — Drop-in Frontend Integration
 *
 * Add to any Borealis module HTML:
 *   <script>window.BOREALIS_API = 'https://your-app.up.railway.app';</script>
 *   <script src="/borealis-backend-connector.js"></script>
 *
 * Or if using Netlify proxy redirects (recommended — zero CORS):
 *   <script>window.BOREALIS_API = '';</script>
 *   <script src="/borealis-backend-connector.js"></script>
 *
 * Provides: fetchFIRMSviaBackend(), refreshAllFIRMS(), fetchAQHIviaBackend(),
 *           chatWithContext(), checkFireAlerts(), fetchViaProxy(), etc.
 */

(function () {
  'use strict';

  const API = window.BOREALIS_API || '';

  if (API) console.log(`[Borealis] Backend: ${API}`);
  else     console.log('[Borealis] Backend: same-origin (Netlify proxy)');

  // ── helper ────────────────────────────────────────────
  async function _get(path) {
    const r = await fetch(`${API}${path}`);
    if (!r.ok) throw new Error(`${path} → ${r.status}`);
    return r.json();
  }
  async function _post(path, body) {
    const r = await fetch(`${API}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) throw new Error(`${path} → ${r.status}`);
    return r.json();
  }

  // ═══ FIRMS ════════════════════════════════════════════

  /** Fetch one sensor's hotspots through backend cache. */
  window.fetchFIRMSviaBackend = function (sensor, days, bbox) {
    const p = new URLSearchParams({
      sensor: sensor || 'VIIRS_SNPP_NRT',
      days:   days   || 1,
      bbox:   bbox   || '-170,14,-49,79'
    });
    return _get(`/api/data/firms/hotspots?${p}`);
  };

  /** Bulk-refresh ALL 5 sensors server-side (parallel). */
  window.refreshAllFIRMS = function (days, bbox) {
    const p = new URLSearchParams({
      days: days || 1,
      bbox: bbox || '-170,14,-49,79'
    });
    return _post(`/api/data/firms/refresh?${p}`);
  };

  /** Fetch FIRMS perimeter KML through backend. */
  window.fetchPerimetersViaBackend = function (sensor, range) {
    const p = new URLSearchParams({
      sensor: sensor || 'VIIRS_SNPP_NRT',
      range:  range  || '24h'
    });
    return _get(`/api/data/firms/perimeters?${p}`);
  };

  /** Fetch FIRMS key status, data availability, gaps. */
  window.fetchFIRMSStatus = function () {
    return _get('/api/data/firms/status');
  };

  // ═══ AQHI ═════════════════════════════════════════════

  /** ECCC Air Quality Health Index (cached 10 min). */
  window.fetchAQHIviaBackend = function () {
    return _get('/api/data/aqhi');
  };

  // ═══ EIA ══════════════════════════════════════════════

  /** US Energy grid demand data (cached 15 min). */
  window.fetchEIAviaBackend = function (region) {
    return _get(`/api/data/eia/grid?region=${region || 'US48'}`);
  };

  // ═══ Generic CORS Proxy ═══════════════════════════════

  /** Proxy any allowlisted URL through the backend. */
  window.fetchViaProxy = async function (url) {
    const r = await fetch(`${API}/api/data/proxy?url=${encodeURIComponent(url)}`);
    if (!r.ok) throw new Error(`Proxy → ${r.status}`);
    return r.text();
  };

  // ═══ Data Snapshot ════════════════════════════════════

  /** Aggregated cache summary (used by AI copilot). */
  window.getDataSnapshot = function () {
    return _get('/api/data/snapshot');
  };

  // ═══ Alerts ═══════════════════════════════════════════

  /** Run fire-proximity check. */
  window.checkFireAlerts = function (radiusKm) {
    return _get(`/api/alerts/check${radiusKm ? '?radius=' + radiusKm : ''}`);
  };

  /** List monitored communities. */
  window.getMonitoredCommunities = function () {
    return _get('/api/alerts/communities');
  };

  /** Add a custom community to the watchlist. */
  window.addMonitoredCommunity = function (name, lat, lng, opts) {
    return _post('/api/alerts/communities', { name, lat, lng, ...opts });
  };

  // ═══ AI Chat with Live Context ════════════════════════

  /**
   * Chat via backend — the AI sees live FIRMS + AQHI data.
   *
   * @param {Array}  messages   [{role:'user',content:'…'}, …]
   * @param {string} module     'PYRO', 'THOR', etc.
   * @param {Object} [mapCtx]   { lat, lng, zoom, layers[], visibleHotspots }
   */
  window.chatWithContext = function (messages, module, mapCtx) {
    return _post('/api/chat', { messages, module, context: mapCtx });
  };

  // ═══ Health ═══════════════════════════════════════════

  window.checkBackendHealth = async function () {
    try { return await _get('/api/health'); }
    catch (e) { return { status: 'offline', error: e.message }; }
  };

  // auto-check on load
  window.checkBackendHealth().then(h => {
    if (h.status === 'operational')
      console.log(`[Borealis] ✅ Backend up | uptime ${h.uptime}s | cache ${h.cache?.active || 0} entries`);
    else
      console.warn('[Borealis] ⚠️ Backend:', h.status, h.error || '');
  });

})();
