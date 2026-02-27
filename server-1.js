/**
 * ╔══════════════════════════════════════════════════════╗
 * ║   BOREALIS AI — Intelligence Backend Server v2.0    ║
 * ║──────────────────────────────────────────────────────║
 * ║   Data Proxy • AI Copilot • Cache • Alerts          ║
 * ╚══════════════════════════════════════════════════════╝
 *
 * This server sits between the Borealis frontend (Netlify)
 * and all external data sources + the Anthropic API.
 *
 * What it does:
 *   1. Proxies & caches NASA FIRMS data (hides MAP_KEY, cuts TX ~90%)
 *   2. Proxies CORS-blocked gov feeds (ECCC, NOAA, EPA, StatCan, TIGER)
 *   3. Runs an AI copilot with LIVE cached-data context injection
 *   4. Monitors for new fire detections near communities (alert engine)
 *
 * Deploy: Railway, Render, Fly.io, or any VPS with Node 18+
 */

const express    = require('express');
const cors       = require('cors');
const rateLimit  = require('express-rate-limit');
const compression = require('compression');
require('dotenv').config();

const dataProxy   = require('./routes/data-proxy');
const chatRoute   = require('./routes/chat');
const alertsRoute = require('./routes/alerts');

const app  = express();
const PORT = process.env.PORT || 3333;

// ─── Validate Required Config ────────────────────────────
const REQUIRED = ['ANTHROPIC_API_KEY', 'NASA_FIRMS_MAP_KEY'];
const missing  = REQUIRED.filter(k => !process.env[k]);
if (missing.length) {
  console.error(`\n❌  Missing env vars: ${missing.join(', ')}`);
  console.error('    Copy .env.example → .env and fill in your keys.\n');
  process.exit(1);
}

// ─── Allowed Origins ─────────────────────────────────────
const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim())
  : [
      'https://pyro-borealis-firewatch.com',
      'https://pyro-boeralis-firewatch.com',
      'http://localhost:3000',
      'http://localhost:8080',
      'http://localhost:5500',
      'http://127.0.0.1:5500'
    ];

// ─── Global Middleware ───────────────────────────────────
app.use(compression());
app.use(express.json({ limit: '50kb' }));

app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true);                       // non-browser
    if (ALLOWED_ORIGINS.some(o => origin.startsWith(o) || o === '*')) {
      return cb(null, true);
    }
    console.warn(`⚠️  CORS blocked: ${origin}`);
    cb(new Error('Not allowed by CORS'));
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type']
}));

// ─── Rate Limiters ───────────────────────────────────────
const dataLimiter = rateLimit({
  windowMs: 60 * 1000,       // 1 min
  max: 120,                   // 120 req / min per IP
  message: { error: 'Data rate limit exceeded. Wait a moment.' },
  standardHeaders: true, legacyHeaders: false,
});

const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,  // 15 min
  max: 40,                    // 40 chat req per 15 min
  message: { error: 'Chat rate limit exceeded. Please wait.' },
  standardHeaders: true, legacyHeaders: false,
});

// ─── Health Check ────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({
    status:   'operational',
    platform: 'Borealis AI Backend',
    version:  '2.0.0',
    uptime:   Math.floor(process.uptime()),
    cache:    dataProxy.getCacheStats(),
    modules:  ['PYRO','VIGIL','THOR','AETHER','HELIOS','NEXUS','HERALD','SPECTRE','PHANTOM']
  });
});

// ─── Route Mounting ──────────────────────────────────────
app.use('/api/data',   dataLimiter, dataProxy.router);
app.use('/api/chat',   chatLimiter, chatRoute);
app.use('/api/alerts', dataLimiter, alertsRoute);

// ─── Global Error Handler ────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error(`[${new Date().toISOString()}] ERROR: ${err.message}`);
  res.status(err.status || 500).json({
    error: process.env.NODE_ENV === 'production'
      ? 'Internal server error'
      : err.message
  });
});

// ─── Start ───────────────────────────────────────────────
app.listen(PORT, () => {
  const key = process.env.NASA_FIRMS_MAP_KEY;
  const model = process.env.CLAUDE_MODEL || 'claude-sonnet-4-5-20250514';
  console.log(`
  ╔══════════════════════════════════════════════════════╗
  ║   🔥  BOREALIS AI — INTELLIGENCE BACKEND v2.0      ║
  ╠══════════════════════════════════════════════════════╣
  ║   Port:      ${String(PORT).padEnd(39)}║
  ║   Origins:   ${String(ALLOWED_ORIGINS.length + ' allowed').padEnd(39)}║
  ║   FIRMS Key: ****${String(key.slice(-8)).padEnd(35)}║
  ║   AI Model:  ${model.substring(0,39).padEnd(39)}║
  ║   Status:    OPERATIONAL ✅                         ║
  ╚══════════════════════════════════════════════════════╝
  `);
});

module.exports = app;
