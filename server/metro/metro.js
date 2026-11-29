// Delhi Metro network: station matching, routes and estimated fares.
// Data: network.json (open stations from Wikipedia line pages; fares are an estimate).
const net = require('./network.json');

const AVG_KM = 1.2;

// ---------- Stations and edges ----------
const stations = new Map(); // name -> { name, lines: Set }
const edges = new Map(); // name -> [{ to, km, line }]

function addEdge(a, b, km, line) {
  if (!edges.has(a)) edges.set(a, []);
  if (!edges.has(b)) edges.set(b, []);
  edges.get(a).push({ to: b, km, line });
  edges.get(b).push({ to: a, km, line });
}

for (const line of net.lines) {
  const total = line.segments.reduce((a, s) => a + s.length, 0);
  const avg = line.lengthKm ? line.lengthKm / Math.max(1, total - 1) : AVG_KM;
  for (const seg of line.segments) {
    // Fill unknown km by interpolating between known points, else by average spacing
    const km = seg.map(([, k]) => k);
    if (km[0] == null) km[0] = 0;
    if (km[km.length - 1] == null) km[km.length - 1] = km[0] + (km.length - 1) * avg;
    let lastKnown = 0;
    for (let i = 1; i < km.length; i++) {
      if (km[i] == null) continue;
      for (let j = lastKnown + 1; j < i; j++) km[j] = km[lastKnown] + ((km[i] - km[lastKnown]) * (j - lastKnown)) / (i - lastKnown);
      lastKnown = i;
    }
    seg.forEach(([name], i) => {
      if (!stations.has(name)) stations.set(name, { name, lines: new Set() });
      stations.get(name).lines.add(line.id);
      if (i > 0) addEdge(seg[i - 1][0], name, Math.max(0.3, km[i] - km[i - 1]), line.id);
    });
    if (line.loop) addEdge(seg[seg.length - 1][0], seg[0][0], avg, line.id);
  }
}
const LINE = Object.fromEntries(net.lines.map((l) => [l.id, l]));
const STATION_NAMES = [...stations.keys()].sort();

// ---------- Name matching ----------
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve',
  'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60 };
function numbersToDigits(s) {
  return s
    .replace(/\b(twenty|thirty|forty|fifty|sixty)[\s-]?(one|two|three|four|five|six|seven|eight|nine)\b/g, (_, t, o) => TENS[t] + ONES.indexOf(o))
    .replace(/\b(twenty|thirty|forty|fifty|sixty)\b/g, (t) => TENS[t])
    .replace(new RegExp(`\\b(${ONES.join('|')})\\b`, 'g'), (w) => ONES.indexOf(w));
}

const key = (s) =>
  numbersToDigits(String(s || '').toLowerCase())
    .replace(/\b(metro\s+)?station\b/g, ' ')
    .replace(/\bphase\b/g, ' ')
    .replace(/\bsec(tor)?\b/g, 'sector')
    .replace(/\bcenter\b/g, 'centre')
    .replace(/[.,()'’\-–]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const variants = new Map(); // key -> canonical name
function addVariant(v, name) {
  const k = key(v);
  if (k && !variants.has(k)) variants.set(k, name);
}
for (const name of STATION_NAMES) {
  addVariant(name, name);
  addVariant(name.replace(/\s*\(.*?\)\s*/g, ' '), name); // without "(New Bus Adda)"
  addVariant(name.split(/\s+-\s+/)[0], name); // "Maujpur" from "Maujpur - Babarpur"
}
for (const [name, list] of Object.entries(net.aliases)) list.forEach((a) => addVariant(a, name));

// Station names in Indian scripts: Hindi spellings from names-hi.json, converted to the other scripts
const HINDI = require('./names-hi.json');
const scripts = require('./scripts');
const LOCAL = {}; // name -> { devanagari, bengali, ... }
for (const name of STATION_NAMES) {
  LOCAL[name] = {};
  for (const sc of scripts.SCRIPTS) {
    const local = scripts.convert(HINDI[name] || name, sc);
    LOCAL[name][sc] = local;
    addVariant(local, name);
    addVariant(local.replace(/\s*\(.*?\)\s*/g, ' '), name);
    addVariant(local.split(/\s+-\s+/)[0], name);
  }
}
const localName = (name, script) => (script && LOCAL[name]?.[script]) || name;

function similarity(a, b) {
  if (a === b) return 1;
  const m = a.length, n = b.length;
  if (!m || !n) return 0;
  const d = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return 1 - d[m][n] / Math.max(m, n);
}

// Returns { station, score, alternatives } or null. Score 1 = exact name or alias.
function matchStation(heard) {
  const k = key(heard);
  if (!k) return null;
  if (variants.has(k)) return { station: variants.get(k), score: 1, alternatives: [] };
  const scored = new Map();
  for (const [v, name] of variants) {
    let s = similarity(k, v);
    if (v.includes(k) || k.includes(v)) s = Math.max(s, 0.8 * Math.min(k.length, v.length) / Math.max(k.length, v.length) + 0.15);
    if (!scored.has(name) || scored.get(name) < s) scored.set(name, s);
  }
  const ranked = [...scored].sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;
  if (!best || best[1] < 0.6) return null;
  return {
    station: best[0],
    score: Number(best[1].toFixed(2)),
    alternatives: ranked.slice(1, 3).filter(([, s]) => s >= best[1] - 0.08).map(([n]) => n),
    ambiguous: second && second[1] >= best[1] - 0.05,
  };
}

// ---------- Routes and fares ----------
// Shortest path by distance, with a small penalty for changing lines.
function route(from, to) {
  if (!stations.has(from) || !stations.has(to) || from === to) return null;
  const CHANGE_PENALTY = 3; // km-equivalent, so the route avoids needless changes
  const best = new Map();
  const queue = [{ node: from, line: null, cost: 0, km: 0, airKm: 0, path: [{ station: from, line: null }] }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    const stateKey = `${cur.node}|${cur.line}`;
    if (best.has(stateKey) && best.get(stateKey) <= cur.cost) continue;
    best.set(stateKey, cur.cost);
    if (cur.node === to) return summarise(cur);
    for (const e of edges.get(cur.node) || []) {
      const change = cur.line && cur.line !== e.line ? CHANGE_PENALTY : 0;
      const air = LINE[e.line].airport;
      // Airport Express costs more, so prefer regular lines unless it's the only way
      queue.push({ node: e.to, line: e.line, cost: cur.cost + e.km * (air ? 2.5 : 1) + change, km: cur.km + e.km, airKm: cur.airKm + (air ? e.km : 0), path: [...cur.path, { station: e.to, line: e.line }] });
    }
  }
  return null;
}

function summarise(r) {
  const legs = [];
  for (let i = 1; i < r.path.length; i++) {
    const { station, line } = r.path[i];
    const last = legs[legs.length - 1];
    if (last && last.line === line) {
      last.to = station;
      last.stops++;
    } else legs.push({ line, lineName: LINE[line].name, color: LINE[line].color, from: r.path[i - 1].station, to: station, stops: 1 });
  }
  const km = Number(r.km.toFixed(1));
  const metroKm = r.km - r.airKm;
  const usesAirport = r.airKm > 0;
  const fare = (metroKm > 0 || !usesAirport ? slabFare(metroKm) : 0) + (usesAirport ? net.airportExpressFare : 0);
  return {
    from: r.path[0].station,
    to: r.path[r.path.length - 1].station,
    km,
    stops: r.path.length - 1,
    interchanges: legs.length - 1,
    minutes: Math.round((r.path.length - 1) * 2.2 + (legs.length - 1) * 5),
    legs,
    fare,
    fareNote: net.fareNote,
  };
}

const slabFare = (km) => net.fareSlabs.find(([max]) => km <= max)[1];

module.exports = { STATION_NAMES, stations, matchStation, route, key, aliases: net.aliases, LOCAL, localName };
