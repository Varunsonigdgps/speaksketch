// Runs the hand-written test set through the app's /api/metro/parse (the full pipeline the user hits)
// and reports accuracy and latency. Run it once with Groq and once with the fine-tuned model running.
//   node training/compare.js http://localhost:3000 [pause-ms]
const fs = require('fs');
const path = require('path');

const BASE = process.argv[2] || 'http://localhost:3000';
const PAUSE = Number(process.argv[3] || 0);
const FILE = process.argv[4] || 'handwritten-test.json'; // or handwritten-multilingual.json
const cases = JSON.parse(fs.readFileSync(path.join(__dirname, FILE), 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const score = { intent: 0, from: 0, to: 0, count: 0, all: 0, effective: 0 };
  const times = [];
  const sources = {};
  const misses = [];
  for (const c of cases) {
    const t = Date.now();
    const res = await fetch(`${BASE}/api/metro/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: c.state, said: c.said, lang: c.lang || 'auto' }),
    });
    const got = await res.json();
    times.push(Date.now() - t);
    sources[got.source] = (sources[got.source] || 0) + 1;
    // A clarifying question with the right station among the options counts as correct for that field
    const fieldOk = (k) => got[k] === c.expect[k] || (got.unclear?.field === k && got.unclear.options?.[0] === c.expect[k]);
    const ok = { intent: got.intent === c.expect.intent, from: fieldOk('from'), to: fieldOk('to'), count: got.count === c.expect.count };
    for (const k of Object.keys(ok)) score[k] += ok[k];
    if (Object.values(ok).every(Boolean)) score.all++;
    // Effective: does the app end up doing the right thing? Mirrors public/metro.js:
    // cancel / swap / confirm ignore the fields; anything with a station or count updates the booking.
    const outcome = (st, o) => {
      if (['cancel', 'swap', 'confirm'].includes(o.intent)) return o.intent;
      const from = o.from ?? (o.unclear?.field === 'from' ? o.unclear.options?.[0] : null);
      const to = o.to ?? (o.unclear?.field === 'to' ? o.unclear.options?.[0] : null);
      if (o.intent === 'unknown' && !from && !to && !o.count) return 'unknown';
      return `${o.intent === 'fare' ? 'fare' : 'book'}|${from ?? st.from}|${to ?? st.to}|${o.count ?? st.count}`;
    };
    if (outcome(c.state, got) === outcome(c.state, c.expect)) score.effective++;
    else misses.push(`${c.said} | expected ${JSON.stringify(c.expect)} | got ${JSON.stringify({ intent: got.intent, from: got.from, to: got.to, count: got.count, unclear: got.unclear })}`);
    if (PAUSE) await sleep(PAUSE);
  }
  const n = cases.length;
  times.sort((a, b) => a - b);
  const report = {
    endpoint: BASE,
    answeredBy: sources,
    n,
    accuracy: Object.fromEntries(Object.entries(score).map(([k, v]) => [k, Math.round((1000 * v) / n) / 10])),
    medianMs: times[Math.floor(n / 2)],
    p90Ms: times[Math.floor(n * 0.9)],
  };
  console.log(JSON.stringify(report, null, 2));
  misses.forEach((m) => console.log('MISS:', m));
})();
