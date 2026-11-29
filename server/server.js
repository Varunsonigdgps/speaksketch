// SpeakSketch server: serves the web app and a small JSON API.
// No dependencies, just Node 20+ (built-in http, fs and fetch).
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ai = require('./ai');
const wispr = require('./wispr');
const metro = require('./metro/metro');
const metroParser = require('./metro/parser');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const PITCH_DIR = path.join(DATA_DIR, 'pitches');
fs.mkdirSync(PITCH_DIR, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

function readBody(req, limit = 30 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('Request too large'), { status: 413 }));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(res, urlPath) {
  let file = urlPath === '/' || urlPath.startsWith('/p/') ? '/index.html' : urlPath === '/metro' ? '/metro.html' : urlPath;
  const full = path.normalize(path.join(PUBLIC_DIR, file));
  if (!full.startsWith(PUBLIC_DIR)) return send(res, 403, { error: 'Forbidden' });
  fs.readFile(full, (err, data) => {
    if (err) return send(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' });
    res.end(data);
  });
}

// ---- Pitch storage: one JSON file per pitch, every version kept ----
const ID_RE = /^[a-z0-9]{8}$/;
const pitchFile = (id) => path.join(PITCH_DIR, `${id}.json`);

function loadPitch(id) {
  if (!ID_RE.test(id) || !fs.existsSync(pitchFile(id))) return null;
  return JSON.parse(fs.readFileSync(pitchFile(id), 'utf8'));
}

function savePitch(id, record) {
  fs.writeFileSync(pitchFile(id), JSON.stringify(record));
}

const routes = {
  'GET /api/config': async () => ({
    ai: ai.mode(),
    model: ai.modelName(),
    wisprApi: wispr.enabled(),
  }),

  // Spoken idea (plus any follow-up answer) -> summary and four points
  'POST /api/understand': async (body) => ai.understand(body),

  // Confirmed points -> 5 to 7 scenes
  'POST /api/pitch': async (body) => ai.pitch(body),

  // Voice change request -> one action and the updated pitch
  'POST /api/edit': async (body) => ai.edit(body),

  // Optional: audio -> text through the Wispr Flow API (needs WISPR_API_KEY)
  'POST /api/transcribe': async (body) => wispr.transcribe(body),

  // ---- Delhi Metro voice tickets (demo: no real payment, tickets are not valid for travel) ----
  'GET /api/metro/info': async () => ({
    parser: metroParser.usingFineTuned() ? 'fine-tuned' : ai.mode() !== 'demo' ? ai.mode() : 'rules',
    stations: metro.STATION_NAMES.length,
  }),
  'GET /api/metro/stations': async () => metro.STATION_NAMES,
  // Station names in each Indian script, for replies in the user's language
  'GET /api/metro/names': async () => metro.LOCAL,
  'POST /api/metro/parse': async (body) => metroParser.parse(body),
  'POST /api/metro/quote': async (body) => {
    const r = metro.route(body.from, body.to);
    if (!r) throw Object.assign(new Error('No route between those stations'), { status: 400 });
    const count = Math.min(10, Math.max(1, Number(body.count) || 1));
    return { ...r, count, total: r.fare * count };
  },
  'POST /api/metro/book': async (body) => {
    const r = metro.route(body.from, body.to);
    if (!r) throw Object.assign(new Error('No route between those stations'), { status: 400 });
    const count = Math.min(10, Math.max(1, Number(body.count) || 1));
    const now = new Date();
    return {
      ticketId: `DEMO-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      demo: true,
      from: r.from,
      to: r.to,
      count,
      total: r.fare * count,
      route: r,
      issuedAt: now.toISOString(),
      validUntil: new Date(now.getTime() + 3 * 60 * 60 * 1000).toISOString(),
    };
  },

  'POST /api/pitches': async (body) => {
    if (!body.pitch) throw Object.assign(new Error('Missing pitch'), { status: 400 });
    const id = crypto.randomBytes(6).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, 'x').slice(0, 8);
    savePitch(id, { id, versions: [{ at: Date.now(), pitch: body.pitch }] });
    return { id, version: 1 };
  },
};

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const key = `${req.method} ${url.pathname}`;

  try {
    if (routes[key]) {
      const body = req.method === 'POST' ? await readBody(req) : {};
      return send(res, 200, await routes[key](body));
    }

    const m = url.pathname.match(/^\/api\/pitches\/([a-z0-9]+)$/);
    if (m) {
      const record = loadPitch(m[1]);
      if (!record) return send(res, 404, { error: 'Pitch not found' });
      if (req.method === 'GET') {
        const latest = record.versions[record.versions.length - 1];
        return send(res, 200, { id: record.id, version: record.versions.length, pitch: latest.pitch });
      }
      if (req.method === 'PUT') {
        const body = await readBody(req);
        if (!body.pitch) return send(res, 400, { error: 'Missing pitch' });
        record.versions.push({ at: Date.now(), pitch: body.pitch });
        record.versions = record.versions.slice(-50);
        savePitch(record.id, record);
        return send(res, 200, { id: record.id, version: record.versions.length });
      }
    }

    if (url.pathname === '/api/health') return send(res, 200, { ok: true });
    if (url.pathname.startsWith('/api/')) return send(res, 404, { error: 'Unknown API route' });
    if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
    return serveStatic(res, url.pathname);
  } catch (err) {
    console.error(`[${key}]`, err.message);
    return send(res, err.status || 500, { error: err.message || 'Server error' });
  }
}

http.createServer(handle).listen(PORT, () => {
  console.log(`SpeakSketch running on http://localhost:${PORT}`);
  console.log(`AI mode: ${ai.mode()}${ai.mode() !== 'demo' ? ` (${ai.modelName()})` : ' (no GEMINI_API_KEY or GROQ_API_KEY, using built-in demo responses)'}`);
  console.log(`Wispr Flow API: ${wispr.enabled() ? 'on' : 'off (voice input uses the Wispr Flow app or the browser mic)'}`);
});
