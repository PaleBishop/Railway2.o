/**
 * BOREALIS AI COPILOT — Context-Aware Chat
 *
 * NOT just a proxy to Claude. Before every API call it:
 *   1. Pulls the live data snapshot from the cache
 *   2. Injects hotspot counts, AQHI readings, sensor status into the prompt
 *   3. Accepts optional mapContext so the AI knows what the user is viewing
 *   4. Returns whether live data was included so the frontend can show a badge
 *
 * POST /api/chat
 * Body: { messages, module, context?: { lat, lng, zoom, layers, visibleHotspots } }
 */

const express = require('express');
const router  = express.Router();

const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY;
const MODEL         = process.env.CLAUDE_MODEL || 'claude-sonnet-4-5-20250514';
const MAX_TOKENS    = parseInt(process.env.MAX_TOKENS || '2048');


// ─── System Prompt Builder ──────────────────────────────

function buildSystemPrompt(module, snap, mapCtx) {

  /* ---- base identity ---- */
  let sys = `You are the Borealis AI Copilot — the intelligence layer for the Borealis Platform Suite.

IDENTITY & TONE:
- Authoritative but approachable. Seasoned analyst briefing a colleague.
- Concise by default; expand when the user asks for depth.
- When you cite a number, use the LIVE DATA below — never invent figures.
- For emergencies: direct to 911 / official channels FIRST, then suggest Borealis modules.
- Cross-reference modules when valuable (e.g. smoke + infrastructure, quake + fire risk).
- Keep answers ≤ 300 words unless the user asks for more.

MODULES:
🔥 PYRO  — Wildfire (FIRMS, GOES, HRDPS, lightning, AQHI)
🛡️ VIGIL — Crime & Public Safety (9 US cities, FBI)
⚡ THOR  — Seismic & Volcanic (USGS, 30 volcanoes)
⛈️ AETHER — Severe Weather (NWS alerts, NEXRAD, flood gauges)
☀️ HELIOS — Celestial (ephemeris, astrology engine)
🏗️ NEXUS — Infrastructure (EIA grid, streamflow, airports, ports, AIS vessels)
📰 HERALD — News Intelligence (GDELT)
👁️ SPECTRE — Cyber (CVE, CISA, threat feeds)
👻 PHANTOM — Exposure Audit (digital footprint)
💰 CAPITAL — Financial Intelligence (market data)`;

  /* ---- live data block ---- */
  sys += '\n\n═══ LIVE DATA (from server cache) ═══\n';

  if (snap && snap.total_hotspots > 0) {
    sys += `\n🔥 FIRE DETECTIONS\n`;
    sys += `   Total hotspots : ${snap.total_hotspots}\n`;
    sys += `   High confidence: ${snap.high_confidence_hotspots}\n`;
    for (const [sensor, info] of Object.entries(snap.firms || {})) {
      sys += `   ${sensor}: ${info.count}  (${info.days}d, fetched ${info.fetched_at})\n`;
    }
  } else {
    sys += `🔥 No FIRMS data cached. The user may need to trigger a data refresh.\n`;
  }

  if (snap?.aqhi) {
    sys += `\n🌬️ AIR QUALITY (AQHI)\n`;
    sys += `   Stations : ${snap.aqhi.stations}\n`;
    sys += `   High risk: ${snap.aqhi.high_risk_count} stations at AQHI ≥ 7\n`;
    if (snap.aqhi.high_risk_locations?.length) {
      for (const l of snap.aqhi.high_risk_locations)
        sys += `   ⚠️  ${l.name}: AQHI ${l.aqhi}\n`;
    }
  }

  if (snap?.firms_tx)
    sys += `\n📊 FIRMS TX this window: ${snap.firms_tx.count}\n`;

  sys += `\nSummary: ${snap?.summary || 'No cached data.'}\n`;
  sys += '═══ END LIVE DATA ═══\n';

  /* ---- map view context ---- */
  if (mapCtx) {
    sys += '\n🗺️ USER MAP VIEW\n';
    if (mapCtx.lat != null) sys += `   Center: ${(+mapCtx.lat).toFixed(4)}, ${(+mapCtx.lng).toFixed(4)}\n`;
    if (mapCtx.zoom)        sys += `   Zoom  : ${mapCtx.zoom}\n`;
    if (mapCtx.layers?.length)      sys += `   Layers: ${mapCtx.layers.join(', ')}\n`;
    if (mapCtx.visibleHotspots != null) sys += `   Visible hotspots in viewport: ${mapCtx.visibleHotspots}\n`;
  }

  /* ---- module hint ---- */
  if (module) {
    const hints = {
      PYRO:    'Wildfire map — help interpret hotspots, weather, smoke, AQHI.',
      VIGIL:   'Crime/safety — help interpret patterns and hotspots.',
      THOR:    'Seismic/volcanic — help interpret magnitudes, depths, alert levels.',
      AETHER:  'Severe weather — help interpret NWS alerts, radar, flood gauges.',
      HELIOS:  'Celestial — astronomical/astrological interpretations.',
      NEXUS:   'Infrastructure — grid demand, streamflow, airports, ports, vessels.',
      HERALD:  'News intelligence — GDELT media patterns and geospatial coverage.',
      SPECTRE: 'Cyber intelligence — CVEs, threat indicators, attack patterns.',
      PHANTOM: 'Exposure audit — digital footprint findings.',
      CAPITAL: 'Financial intelligence — market data and analysis.',
    };
    sys += `\nACTIVE MODULE: ${module}. ${hints[module] || ''}\n`;
  }

  return sys;
}


// ─── POST / ─────────────────────────────────────────────

router.post('/', async (req, res) => {
  try {
    const { messages, module, context: mapCtx } = req.body;

    /* validate */
    if (!messages || !Array.isArray(messages) || !messages.length)
      return res.status(400).json({ error: 'messages[] required.' });

    for (const m of messages) {
      if (!['user','assistant'].includes(m.role) || typeof m.content !== 'string')
        return res.status(400).json({ error: 'Bad message format.' });
      if (m.content.length > 5000)
        return res.status(400).json({ error: 'Message too long (max 5 000 chars).' });
    }

    const trimmed = messages.slice(-20);

    /* pull live snapshot */
    let snap = null;
    try {
      const dp = require('./data-proxy');
      snap = dp.buildDataSnapshot();
    } catch (e) {
      console.warn('[Chat] snapshot unavailable:', e.message);
    }

    const systemPrompt = buildSystemPrompt(module, snap, mapCtx);

    /* call Anthropic */
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type':     'application/json',
        'x-api-key':        ANTHROPIC_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model:      MODEL,
        max_tokens: MAX_TOKENS,
        system:     systemPrompt,
        messages:   trimmed
      })
    });

    if (!r.ok) {
      const body = await r.text();
      console.error(`[Chat] Anthropic ${r.status}:`, body);
      if (r.status === 429) return res.status(429).json({ error: 'AI busy. Try again shortly.' });
      if (r.status === 401) return res.status(500).json({ error: 'AI config error (bad key?).' });
      return res.status(502).json({ error: 'AI temporarily unavailable.' });
    }

    const data = await r.json();
    const text = data.content.filter(b => b.type === 'text').map(b => b.text).join('\n');

    if (data.usage) {
      console.log(`[Chat] ${module||'HUB'} | in:${data.usage.input_tokens} out:${data.usage.output_tokens} | live-data:${!!snap}`);
    }

    res.json({
      response:       text,
      module:         module || 'HUB',
      has_live_data:  !!snap,
      data_summary:   snap?.summary || null,
      usage:          data.usage ? { input_tokens: data.usage.input_tokens, output_tokens: data.usage.output_tokens } : undefined
    });
  } catch (err) {
    console.error('[Chat]', err);
    res.status(500).json({ error: 'Internal error.' });
  }
});

module.exports = router;
