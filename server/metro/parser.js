// Turns one spoken ticket request into {intent, from, to, count}.
// Order: the fine-tuned model (METRO_MODEL_URL) -> Groq/Gemini with the station list -> simple rules.
// Every station the model returns is checked against the real network before it is used.
const fs = require('fs');
const path = require('path');
const metro = require('./metro');
const ai = require('../ai');

const MODEL_URL = process.env.METRO_MODEL_URL || '';

// Only use the fine-tuned model when it answers; check now and every 30 s (it is optional and needs a GPU).
let modelUp = false;
async function checkModel() {
  if (!MODEL_URL) return;
  try {
    const res = await fetch(MODEL_URL, { signal: AbortSignal.timeout(1500) });
    const was = modelUp;
    modelUp = res.ok;
    if (modelUp && !was) console.log(`Fine-tuned metro model is up at ${MODEL_URL}`);
  } catch {
    modelUp = false;
  }
}
checkModel();
setInterval(checkModel, 30000).unref();
const SYSTEM = fs.readFileSync(path.join(__dirname, 'system-prompt.txt'), 'utf8');
const LLM_SYSTEM = `${SYSTEM}

Official station names (use exactly one of these):
${metro.STATION_NAMES.join('; ')}

Common other names: ${Object.entries(metro.aliases).map(([n, a]) => `${a.join('/')} = ${n}`).join('; ')}`;

// ---------- Simple rules, used only if no AI is available ----------
const COUNT_WORDS = { one: 1, a: 1, single: 1, ek: 1, oru: 1, two: 2, do: 2, rendu: 2, three: 3, teen: 3, moonu: 3, four: 4, char: 4,
  chaar: 4, naalu: 4, five: 5, paanch: 5, anju: 5 };
function rules({ said }) {
  const s = ` ${String(said).toLowerCase()} `;
  const out = { intent: 'book', from: null, to: null, count: null };
  if (/\b(kitna|kitne|fare|how much|kiraya|evlo)\b/.test(s)) out.intent = 'fare';
  else if (/^\s*(yes|haan|ha|ok|okay|theek|confirm|book karo|aamaa|sari|pay|bilkul)\b/.test(s)) return { ...out, intent: 'confirm' };
  else if (/^\s*(no|nahi|cancel|rehne do|venaam|stop)\s*$/.test(s)) return { ...out, intent: 'cancel' };
  else if (/\b(ulta|swap|reverse|other way)\b/.test(s)) return { ...out, intent: 'swap' };
  const c = s.match(/\b(\d|one|a|single|ek|oru|two|do|rendu|three|teen|moonu|four|char|chaar|naalu|five|paanch|anju)\s+(tickets?|log|people|per)\b/);
  if (c) out.count = Number(c[1]) || COUNT_WORDS[c[1]];
  const clean = s.replace(/\b(mujhe|bhaiya|ticket|tickets|chahiye|jaana hai|jana hai|please|book|karo|ka|ke|ki|tak|ku|venum|poganum|i want to go|take me)\b/g, ' ');
  let m = clean.match(/(?:from\s+)?(.+?)\s+(?:se|to|la irundhu|from)\s+(.+)/);
  if (m) {
    out.from = m[1].trim();
    out.to = m[2].replace(/\b(\d|one|two|three|ek|do|teen|rendu)\b.*$/, '').trim();
  } else if (clean.trim()) out.to = clean.replace(/\b(\d|one|two|three|ek|do|teen|rendu)\b/g, '').trim() || null;
  if (!out.from && !out.to && !out.count) out.intent = out.intent === 'fare' ? 'fare' : 'unknown';
  return out;
}

async function callFineTuned(input) {
  const res = await fetch(`${MODEL_URL}/parse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) throw new Error(`fine-tuned model ${res.status}`);
  return { ...(await res.json()), source: 'fine-tuned' };
}

// Check a station the model gave us; ask the user if it isn't a real one.
function resolve(field, value, out) {
  if (!value) return null;
  const m = metro.matchStation(value);
  if (m && m.score >= 0.85 && !m.ambiguous) return m.station;
  out.unclear = { field, heard: value, options: m ? [m.station, ...m.alternatives].slice(0, 3) : [] };
  return null;
}

const LANG_CODES = ['auto', 'en', 'hi', 'mr', 'bn', 'ta', 'te', 'gu', 'pa', 'kn', 'ml'];

async function parse({ state = {}, said = '', lang = 'auto' }) {
  const input = {
    state: { from: state.from || null, to: state.to || null, count: state.count || 1 },
    said: String(said).slice(0, 400),
    lang: LANG_CODES.includes(lang) ? lang : 'auto',
  };
  const started = Date.now();
  let out = null;
  if (MODEL_URL && modelUp) {
    try {
      out = await callFineTuned(input);
    } catch (err) {
      console.warn('Fine-tuned metro model failed:', err.message);
    }
  }
  if (!out) {
    const user = `state: from=${input.state.from ?? 'none'}; to=${input.state.to ?? 'none'}; count=${input.state.count}; lang=${input.lang}\nsaid: ${input.said}`;
    out = await ai.complete(LLM_SYSTEM, { message: user }, () => rules(input), 0.1);
  }
  const result = {
    intent: ['book', 'fare', 'confirm', 'cancel', 'swap', 'unknown'].includes(out.intent) ? out.intent : 'unknown',
    from: null,
    to: null,
    count: Number.isInteger(out.count) && out.count > 0 && out.count <= 10 ? out.count : null,
    source: out.source === 'fallback' || out.source === 'demo' ? 'rules' : out.source,
    model: out.model || (out.source === 'fine-tuned' ? 'metro-parser (fine-tuned Qwen2.5-1.5B)' : undefined),
    ms: Date.now() - started,
  };
  result.from = resolve('from', out.from, result);
  result.to = resolve('to', out.to, result);
  // "Ek second ruko" / "last metro kitne baje" are about time, not tickets: never change the count or ask fare for them.
  if (/\b(second|seconds|minute|minutes|min|sec|baje|time|samay|nimisham)\b/i.test(input.said) &&
      !/\b(ticket|tickets|log|people|per|passengers?)\b/i.test(input.said) && !result.from && !result.to) {
    result.count = null;
    result.intent = 'unknown';
  }
  // "Haan book kar do" sometimes comes back as "book" repeating the same trip: that's a yes.
  const nothingNew = (!result.from || result.from === input.state.from) && (!result.to || result.to === input.state.to) &&
    (!result.count || result.count === input.state.count);
  if (result.intent === 'book' && nothingNew && input.state.from && input.state.to &&
      (/\b(haan|ha|ho|hyan|yes|ok|okay|theek|thik|confirm|book (kar|karo|kara|koro|it|pannunga|cheyyandi|maadi|cheyyu)|kar do|aamaa|sari|sare|avunu|houdu|athe|sheri|barabar|go ahead|pay)\b/i.test(input.said) ||
       /(हाँ|हां|हो|ठीक|ਹਾਂ|হ্যাঁ|ஆமா|சரி|అవును|సరే|હા|ಹೌದು|ಸರಿ|അതെ|ശരി)/.test(input.said))) {
    result.intent = 'confirm';
  }
  return result;
}

module.exports = { parse, rules, usingFineTuned: () => modelUp };
