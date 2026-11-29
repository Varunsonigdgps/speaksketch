/* Delhi Metro ticket by voice. Every utterance goes to /api/metro/parse, which uses the fine-tuned
   model (or Groq, or rules) and returns {intent, from, to, count}. Booking is a demo: no payment. */
const $ = (id) => document.getElementById(id);
// LANGS, SAY and detectLanguage come from metro-lang.js
const trip = {
  from: null, to: null, count: 1, quote: null, busy: false, muted: false,
  choice: 'auto', // what the dropdown says
  lang: 'en', // the language we reply in (the choice, or what we detected)
  romanReplies: false, // reply in English letters instead of the language's own script
  nativeInput: false, // whether the user last wrote in their own script
};
let NAMES = {}; // station -> { devanagari, bengali, ... }

/* ---------------- Replies in the chosen language ---------------- */
const useNative = () => !trip.romanReplies && !!LANGS[trip.lang]?.script && !!SAY[trip.lang]?.native;
const t = () => {
  const pack = SAY[trip.lang] || SAY.en;
  return (useNative() ? pack.native : pack.roman) || SAY.en.roman;
};
// A station's name as the reply language writes it
const show = (name) => (useNative() && NAMES[name]?.[LANGS[trip.lang].script]) || name;
const shown = (q) => ({ ...q, from: show(q.from), to: show(q.to) });

/* ---------------- Speaking and UI helpers ---------------- */
function speak(text) {
  if (trip.muted || !('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/₹/g, ''));
  u.lang = useNative() ? LANGS[trip.lang].speech : 'en-IN';
  const voices = speechSynthesis.getVoices();
  const v = voices.find((x) => x.lang.replace('_', '-') === u.lang) || voices.find((x) => x.lang.startsWith(u.lang.slice(0, 2)));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}
function bubble(who, text, via) {
  const b = document.createElement('div');
  b.className = `bubble ${who}`;
  b.textContent = text;
  if (via) {
    const v = document.createElement('span');
    v.className = 'via';
    v.textContent = via;
    b.appendChild(v);
  }
  $('chat').prepend(b);
}
function reply(text) {
  bubble('app', text);
  $('dockStatus').textContent = text;
  speak(text);
}
async function api(path, body) {
  const res = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function render() {
  $('fromInput').value = trip.from ? show(trip.from) : '';
  $('toInput').value = trip.to ? show(trip.to) : '';
  $('fromInput').classList.toggle('filled', !!trip.from);
  $('toInput').classList.toggle('filled', !!trip.to);
  $('countText').textContent = trip.count;
  const q = trip.quote;
  $('routeCard').hidden = !q;
  if (!q) return;
  $('routeSummary').textContent = `${show(q.from)} → ${show(q.to)}`;
  $('routeMeta').textContent = `${q.stops} stops · about ${q.minutes} min · ${q.interchanges ? `${q.interchanges} change${q.interchanges > 1 ? 's' : ''}` : 'no change'} · ${q.km} km`;
  $('fareTotal').textContent = `₹${q.total}`;
  $('fareEach').textContent = q.count > 1 ? `${q.count} × ₹${q.fare}` : 'per ticket';
  $('fareNote').textContent = q.fareNote;
  $('legs').innerHTML = '';
  for (const leg of q.legs) {
    const li = document.createElement('li');
    li.className = 'leg';
    li.innerHTML = '<div class="leg-bar"></div><div><b></b><span></span></div>';
    li.querySelector('.leg-bar').style.background = leg.color;
    li.querySelector('b').textContent = leg.lineName;
    li.querySelector('span').textContent = `${leg.from} → ${leg.to} · ${leg.stops} stop${leg.stops > 1 ? 's' : ''}`;
    $('legs').appendChild(li);
  }
  $('bookBtn').textContent = `Book ${q.count} ticket${q.count > 1 ? 's' : ''} · ₹${q.total} (demo)`;
}

function showOptions(field, options) {
  const box = $('options');
  box.innerHTML = '';
  box.hidden = !options.length;
  for (const name of options) {
    const b = document.createElement('button');
    b.textContent = name;
    b.addEventListener('click', () => {
      trip[field] = name;
      box.hidden = true;
      afterChange();
    });
    box.appendChild(b);
  }
}

async function afterChange({ announce = true } = {}) {
  trip.quote = null;
  if (trip.from && trip.to && trip.from === trip.to) {
    trip.to = null;
    render();
    return reply(t().same);
  }
  if (trip.from && trip.to) {
    try {
      trip.quote = await api('/api/metro/quote', { from: trip.from, to: trip.to, count: trip.count });
    } catch {
      trip.quote = null;
    }
  }
  render();
  if (!announce) return;
  if (!trip.to) return reply(t().askTo);
  if (!trip.from) return reply(t().askFrom);
  if (trip.quote) reply(t().quote(shown(trip.quote)));
}

/* ---------------- One utterance ---------------- */
async function onUserText(raw, via = 'typed') {
  const said = String(raw || '').trim();
  if (!said || trip.busy) return;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  $('voiceText').value = '';
  const seen = detectLanguage(said, trip.lang);
  trip.lang = trip.choice === 'auto' ? seen.lang : trip.choice;
  // Reply in the same writing as the user, unless the "Reply in" menu says otherwise
  const mode = $('replyMode').value;
  trip.romanReplies = mode === 'roman' || (mode === 'same' && !seen.native);
  bubble('user', said, via === 'wispr' ? 'via Wispr Flow' : via === 'mic' ? 'via browser mic' : 'typed');
  trip.busy = true;
  $('dockStatus').textContent = 'Understanding…';
  try {
    const p = await api('/api/metro/parse', { state: { from: trip.from, to: trip.to, count: trip.count }, said, lang: trip.choice === 'auto' ? 'auto' : trip.choice });
    $('dockStatus').textContent = `Understood by ${p.source}${p.ms ? ` in ${p.ms} ms` : ''}`;
    $('options').hidden = true;

    if (p.intent === 'cancel') {
      Object.assign(trip, { from: null, to: null, count: 1, quote: null });
      render();
      return reply(t().cancelled);
    }
    if (p.intent === 'swap') {
      [trip.from, trip.to] = [trip.to, trip.from];
      await afterChange({ announce: false });
      return reply(trip.quote ? `${t().swapped} ${t().quote(shown(trip.quote))}` : t().swapped);
    }
    if (p.intent === 'confirm') {
      if (trip.quote) return book();
      return afterChange();
    }
    if (p.intent === 'unknown' && !p.from && !p.to && !p.count && !p.unclear) return reply(t().unknown);

    if (p.from) trip.from = p.from;
    if (p.to) trip.to = p.to;
    if (p.count) trip.count = p.count;

    if (p.unclear) {
      await afterChange({ announce: false });
      showOptions(p.unclear.field, p.unclear.options);
      return reply(p.unclear.options.length ? t().pick(p.unclear.options.map(show)) : t().notFound(p.unclear.heard));
    }
    if (p.intent === 'fare') {
      await afterChange({ announce: false });
      if (trip.quote) return reply(t().fare(shown(trip.quote)));
      return reply(t().needBoth);
    }
    await afterChange();
  } catch (err) {
    reply('Sorry, something went wrong. Please try again.');
  } finally {
    trip.busy = false;
  }
}

async function book() {
  if (!trip.quote) return;
  const ticket = await api('/api/metro/book', { from: trip.from, to: trip.to, count: trip.count });
  $('routeCard').hidden = true;
  $('ticket').hidden = false;
  $('ticketRoute').textContent = `${show(ticket.from)} → ${show(ticket.to)}`;
  $('ticketMeta').textContent = `${ticket.count} passenger${ticket.count > 1 ? 's' : ''} · ₹${ticket.total} (not charged) · ${ticket.ticketId} · valid till ${new Date(ticket.validUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  drawDemoQr(ticket.ticketId);
  $('ticket').scrollIntoView({ behavior: 'smooth' });
  reply(t().booked);
}

// A QR-looking pattern made from the ticket id. It is not a real QR code and won't open any gate.
function drawDemoQr(id) {
  const c = $('qr').getContext('2d');
  const n = 21, s = 8;
  let h = [...id].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7);
  c.fillStyle = '#fff';
  c.fillRect(0, 0, n * s, n * s);
  c.fillStyle = '#2B2118';
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      h = (h * 1103515245 + 12345) >>> 0;
      if ((h >> 16) & 1) c.fillRect(x * s, y * s, s, s);
    }
  for (const [fx, fy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
    c.fillStyle = '#2B2118'; c.fillRect(fx * s, fy * s, 7 * s, 7 * s);
    c.fillStyle = '#fff'; c.fillRect((fx + 1) * s, (fy + 1) * s, 5 * s, 5 * s);
    c.fillStyle = '#2B2118'; c.fillRect((fx + 2) * s, (fy + 2) * s, 3 * s, 3 * s);
  }
}

/* ---------------- Voice input: Wispr Flow, browser mic, typing ---------------- */
const box = $('voiceText');
let wisprTimer, lastLen = 0, listening = false, rec = null;
box.addEventListener('input', (e) => {
  const jump = box.value.length - lastLen;
  lastLen = box.value.length;
  clearTimeout(wisprTimer);
  if (!listening && (e.inputType === 'insertFromPaste' || (e.data && e.data.length > 8) || jump > 8)) {
    $('dockStatus').textContent = 'Got your words from Wispr Flow…';
    wisprTimer = setTimeout(() => onUserText(box.value, 'wispr'), 1000);
  }
});
box.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    clearTimeout(wisprTimer);
    onUserText(box.value);
  } else if (e.key.length === 1) clearTimeout(wisprTimer);
});
$('sendBtn').addEventListener('click', () => onUserText(box.value));

$('micBtn').addEventListener('click', () => {
  if (listening) return rec?.stop();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    $('dockStatus').textContent = 'No built-in speech here. Click the box and dictate with Wispr Flow.';
    return box.focus();
  }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  rec = new SR();
  rec.lang = LANGS[trip.choice]?.speech || 'en-IN';
  rec.interimResults = true;
  let finalText = '';
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) finalText += e.results[i][0].transcript + ' ';
      else interim += e.results[i][0].transcript;
    }
    box.value = (finalText + interim).trim();
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed') {
      $('dockStatus').textContent = 'Mic is blocked. Type here or dictate with Wispr Flow.';
      box.focus();
    }
  };
  rec.onend = () => {
    listening = false;
    $('micBtn').classList.remove('listening');
    const text = (finalText || box.value).trim();
    if (text) onUserText(text, 'mic');
  };
  listening = true;
  $('micBtn').classList.add('listening');
  $('dockStatus').textContent = 'Listening…';
  rec.start();
});

/* ---------------- Buttons and typing fallback ---------------- */
$('swapBtn').addEventListener('click', () => {
  [trip.from, trip.to] = [trip.to, trip.from];
  afterChange();
});
$('plusBtn').addEventListener('click', () => { trip.count = Math.min(10, trip.count + 1); afterChange({ announce: false }); });
$('minusBtn').addEventListener('click', () => { trip.count = Math.max(1, trip.count - 1); afterChange({ announce: false }); });
for (const field of ['from', 'to']) {
  $(`${field}Input`).addEventListener('change', (e) => {
    const v = e.target.value.trim();
    if (stationByLabel[v]) {
      trip[field] = stationByLabel[v];
      afterChange();
    } else if (v) onUserText(field === 'from' ? `from ${v}` : `to ${v}`);
  });
}
$('bookBtn').addEventListener('click', book);
$('newBtn').addEventListener('click', () => {
  Object.assign(trip, { from: null, to: null, count: 1, quote: null });
  $('ticket').hidden = true;
  render();
  reply(t().askTo);
});
$('muteBtn').addEventListener('click', () => {
  trip.muted = !trip.muted;
  $('muteBtn').textContent = trip.muted ? '🔇' : '🔊';
  if (trip.muted && 'speechSynthesis' in window) speechSynthesis.cancel();
});

/* ---------------- Language menus ---------------- */
const langSelect = $('langSelect');
langSelect.innerHTML = '<option value="auto">Auto (detect)</option>' +
  Object.entries(LANGS).map(([code, l]) => `<option value="${code}">${l.label}</option>`).join('');
function applyLanguage({ greet = true } = {}) {
  trip.choice = langSelect.value;
  trip.lang = trip.choice === 'auto' ? 'en' : trip.choice;
  const mode = $('replyMode').value;
  trip.romanReplies = mode === 'roman' || (mode === 'same' && trip.choice === 'en');
  try { localStorage.setItem('metro-lang', JSON.stringify({ lang: trip.choice, mode })); } catch {}
  $('voiceText').placeholder = trip.choice === 'auto' || trip.choice === 'en' ? 'Speak or type…' : `${LANGS[trip.choice].label.split(' · ')[0]} or English letters…`;
  fillStationList();
  render();
  if (greet && !trip.from && !trip.to) reply(t().unknown);
}
langSelect.addEventListener('change', () => applyLanguage());
$('replyMode').addEventListener('change', () => applyLanguage({ greet: false }));

// Station suggestions in the chosen script and in English
let stationSet = new Set();
let stationByLabel = {};
function fillStationList() {
  const script = LANGS[trip.choice]?.script;
  stationByLabel = {};
  const opts = [];
  for (const name of stationSet) {
    stationByLabel[name] = name;
    opts.push(`<option value="${name.replace(/"/g, '&quot;')}">`);
    const local = script && NAMES[name]?.[script];
    if (local && local !== name) {
      stationByLabel[local] = name;
      opts.push(`<option value="${local.replace(/"/g, '&quot;')}">${name}</option>`);
    }
  }
  $('stationList').innerHTML = opts.join('');
}

(async function init() {
  if ('speechSynthesis' in window) speechSynthesis.getVoices();
  try {
    const saved = JSON.parse(localStorage.getItem('metro-lang') || 'null');
    if (saved?.lang && (saved.lang === 'auto' || LANGS[saved.lang])) langSelect.value = saved.lang;
    if (saved?.mode) $('replyMode').value = saved.mode;
  } catch {}
  try {
    const info = await api('/api/metro/info');
    const label = { 'fine-tuned': 'Fine-tuned model', rules: 'Rules (no AI)' }[info.parser] || `AI: ${info.parser.replace('+', ' / ')}`;
    $('parserBadge').textContent = label;
    $('parserBadge').classList.toggle('demo', info.parser === 'rules');
    stationSet = new Set(await api('/api/metro/stations'));
    NAMES = await api('/api/metro/names');
  } catch {}
  applyLanguage({ greet: false });
  bubble('app', trip.choice === 'auto'
    ? 'Namaste! Pick your language above, or just speak. For example: "Rajiv Chowk se Hauz Khas, do ticket".'
    : t().unknown);
})();
