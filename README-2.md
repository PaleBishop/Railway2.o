# 🔥 Borealis AI — Intelligence Backend v2.0

The cloud brain behind the [Borealis Intelligence Platform Suite](https://pyro-borealis-firewatch.com).

```
┌─────────────────────┐        ┌──────────────────────┐        ┌─────────────────┐
│   Browser / Netlify  │───────▶│   Railway Backend     │───────▶│  External APIs  │
│                      │        │   (this repo)         │        │                 │
│  pyro-borealis-      │◀───────│  • Data proxy + cache │◀───────│  NASA FIRMS     │
│  firewatch.com       │        │  • AI copilot         │        │  ECCC / NOAA    │
│                      │        │  • Alert engine       │        │  Anthropic API  │
│  API keys: NONE ✅   │        │  API keys: HERE 🔒    │        │  EIA / AIS      │
└─────────────────────┘        └──────────────────────┘        └─────────────────┘
```

## What This Does

| Feature | Before (client-only) | After (with backend) |
|---------|---------------------|---------------------|
| API keys | Exposed in HTML source | Hidden server-side |
| CORS | Blocked by half the gov feeds | All proxied, zero blocks |
| FIRMS data | 5 browser fetches per load | Cached 5 min, 1 fetch serves all users |
| AI copilot | Generic Q&A | Sees LIVE hotspot counts, AQHI, sensor status |
| Alerts | None | 23 communities monitored for fire proximity |
| Transaction cost | ~15-20 FIRMS TX per page load | ~90% reduction via cache |

---

## 🚀 Deploy to Railway (5 minutes)

### 1. Push to GitHub

```bash
git clone <this-repo>
cd borealis-ai-backend

# Or if starting fresh:
git init && git add . && git commit -m "Borealis Backend v2.0"
git remote add origin git@github.com:YOUR_USERNAME/borealis-ai-backend.git
git push -u origin main
```

### 2. Deploy on Railway

1. Sign up at [railway.com](https://railway.com) (free, GitHub OAuth)
2. **New Project** → **Deploy from GitHub Repo** → select this repo
3. Railway auto-detects Node.js → runs `npm install` + `npm start`

### 3. Set Environment Variables

In Railway dashboard → your project → **Variables**:

| Variable | Value | Required |
|----------|-------|:--------:|
| `ANTHROPIC_API_KEY` | Your key from console.anthropic.com | ✅ |
| `NASA_FIRMS_MAP_KEY` | `e2a17a0d2eb318010aec6d90b24e840d` | ✅ |
| `ALLOWED_ORIGINS` | `https://pyro-borealis-firewatch.com,https://pyro-boeralis-firewatch.com` | ✅ |
| `EIA_API_KEY` | `GaKz3lFbpiptdc23mjFDc3SwrTzAZUHTDkqZZG0g` | |
| `AISSTREAM_API_KEY` | `36e1bd15a908dc06a0ba03431a3559f459283e38` | |
| `CLAUDE_MODEL` | `claude-sonnet-4-5-20250514` | |
| `MAX_TOKENS` | `2048` | |
| `NODE_ENV` | `production` | |

> ⚠️ Do NOT set `PORT` — Railway injects it automatically.

### 4. Test It

```bash
curl https://YOUR-APP.up.railway.app/api/health
```

Expected:
```json
{
  "status": "operational",
  "platform": "Borealis AI Backend",
  "version": "2.0.0"
}
```

### 5. Connect Your Netlify Frontend

Add these redirects to your existing `netlify.toml` (replace `YOUR-APP`):

```toml
# ─── Route /api/* to Railway Backend ─────────────────
[[redirects]]
  from = "/api/chat"
  to = "https://YOUR-APP.up.railway.app/api/chat"
  status = 200
  force = true

[[redirects]]
  from = "/api/data/*"
  to = "https://YOUR-APP.up.railway.app/api/data/:splat"
  status = 200
  force = true

[[redirects]]
  from = "/api/alerts/*"
  to = "https://YOUR-APP.up.railway.app/api/alerts/:splat"
  status = 200
  force = true

[[redirects]]
  from = "/api/health"
  to = "https://YOUR-APP.up.railway.app/api/health"
  status = 200
  force = true
```

This makes your frontend call `/api/data/firms/hotspots` → Netlify proxies it to Railway → Railway fetches from NASA. **Zero CORS issues, zero frontend changes needed.**

### 6. Add the Connector Script (optional)

For richer integration, add `borealis-backend-connector.js` to your Netlify site and include it in your HTML:

```html
<!-- Use same-origin since Netlify proxies /api/* -->
<script>window.BOREALIS_API = '';</script>
<script src="/borealis-backend-connector.js"></script>
```

Then in your JS:
```javascript
// Cached FIRMS data (no API key in browser!)
const fires = await fetchFIRMSviaBackend('VIIRS_SNPP_NRT', 1);

// Bulk refresh all 5 sensors (server-side parallel)
const all = await refreshAllFIRMS(1);

// AI chat that sees live data
const ai = await chatWithContext(
  [{ role: 'user', content: 'Which fires are most dangerous right now?' }],
  'PYRO',
  { lat: 50.67, lng: -120.33, zoom: 8 }
);

// Fire proximity alerts
const alerts = await checkFireAlerts(50); // 50km radius
```

---

## 📡 API Reference

### Data Proxy — `/api/data/`

| Method | Endpoint | Description | Cache |
|--------|----------|-------------|-------|
| `GET` | `/firms/hotspots?sensor=&days=&bbox=` | FIRMS hotspot CSV → JSON | 5 min |
| `GET` | `/firms/perimeters?sensor=&range=` | FIRMS KML perimeters | 10 min |
| `GET` | `/firms/status` | Key status + availability + gaps | 2 min |
| `POST` | `/firms/refresh?days=&bbox=` | Bulk refresh all 5 sensors | — |
| `GET` | `/aqhi` | ECCC AQHI GeoJSON | 10 min |
| `GET` | `/eia/grid?region=` | US energy grid demand | 15 min |
| `GET` | `/proxy?url=` | CORS proxy (allowlisted domains) | 5 min |
| `GET` | `/snapshot` | Aggregated data summary (for AI) | — |
| `GET` | `/cache/stats` | Cache hit/miss statistics | — |

### AI Copilot — `/api/chat`

```
POST /api/chat
Content-Type: application/json

{
  "messages": [
    { "role": "user", "content": "What fires should I watch?" }
  ],
  "module": "PYRO",
  "context": {                    ← optional map state
    "lat": 50.67,
    "lng": -120.33,
    "zoom": 8,
    "layers": ["VIIRS_SNPP", "HRDPS_WIND"],
    "visibleHotspots": 47
  }
}
```

The AI automatically receives a LIVE DATA block in its system prompt with:
- FIRMS hotspot counts per sensor
- High-confidence detection count
- AQHI station readings and high-risk locations
- FIRMS transaction usage
- User's current map viewport

### Alert Engine — `/api/alerts/`

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/check?radius=50` | Run proximity scan |
| `GET` | `/communities` | List 23 monitored communities |
| `POST` | `/communities` | Add custom community `{name, lat, lng}` |
| `GET` | `/history?limit=20` | Recent alert history |

### Health — `/api/health`

```json
{
  "status": "operational",
  "platform": "Borealis AI Backend",
  "version": "2.0.0",
  "uptime": 3600,
  "cache": { "active": 12, "expired": 0, "total": 12 }
}
```

---

## 💰 Cost

| Component | Monthly Cost |
|-----------|-------------|
| Railway (Hobby) | ~$5-10 |
| AI — Haiku 4.5 (recommended to start) | ~$12-30 |
| AI — Sonnet 4.5 (premium quality) | ~$60-150 |
| NASA FIRMS | Free |
| ECCC / NOAA / StatCan | Free |
| **Total (Haiku)** | **~$17-40/month** |

Switch models by changing one Railway env var — zero code changes.

---

## 📁 File Structure

```
borealis-ai-backend/
├── server.js                        ← Express hub
├── routes/
│   ├── data-proxy.js                ← FIRMS/AQHI/EIA cache + CORS proxy
│   ├── chat.js                      ← AI copilot with live context
│   └── alerts.js                    ← Fire proximity engine
├── borealis-backend-connector.js    ← Frontend drop-in script
├── package.json
├── .env.example                     ← Config template
├── .gitignore
├── Dockerfile
├── Procfile
├── railway.json
└── README.md                        ← You are here
```

---

## 🔮 Next Steps

Once running, you can incrementally add:

1. **Persistent DB** — Turso (SQLite edge) or Supabase (Postgres) for historical FIRMS storage
2. **Scheduled refresh** — Cron every 5 min keeps cache warm for instant loads
3. **WebSocket push** — Real-time fire alerts to connected browsers
4. **RAG** — Feed wildfire manuals + CIFFC reports into a vector store for deeper AI answers
5. **Cross-module bus** — Thor quakes + Pyro fires + Aether weather = compound risk scoring
6. **User accounts** — Save custom views, alert prefs, watchlists

---

Built with 🔥 by Borealis AI
