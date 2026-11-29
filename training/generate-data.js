// Builds the fine-tuning dataset for the Delhi Metro voice ticket parser, in 10 languages.
// Input to the model: booking state + chosen language + what the user said (own script or English letters,
// with speech errors). Output: {"intent","from","to","count"} with official station names in English.
//
// Usage: node training/generate-data.js   -> writes training/data/{train,val,test}.jsonl
const fs = require('fs');
const path = require('path');
const metro = require('../server/metro/metro.js');
const { convert } = require('../server/metro/scripts.js');
const HINDI_NAMES = require('../server/metro/names-hi.json');
const { LANGS } = require('./languages.js');

// Deterministic random numbers so the dataset is reproducible
let seed = 20261130;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const chance = (p) => rand() < p;

const SYSTEM = `You are the voice ticket assistant for Delhi Metro. Read the booking state, the language the user
chose (or auto) and what the user said. They may speak English, Hindi, Marathi, Bengali, Tamil, Telugu, Gujarati,
Punjabi, Kannada or Malayalam, written in that language's script or in English letters, often mixed, with speech
recognition mistakes. Reply with JSON only:
{"intent":"book|fare|confirm|cancel|swap|unknown","from":<station or null>,"to":<station or null>,"count":<number or null>}
Use official Delhi Metro station names in English. Fill only what the user said in this message.`;

const STATIONS = metro.STATION_NAMES;
const POPULAR = ['Rajiv Chowk', 'Kashmere Gate', 'New Delhi', 'Hauz Khas', 'Noida City Centre', 'Dwarka Sector 21',
  'Botanical Garden', 'Chandni Chowk', 'Karol Bagh', 'Lajpat Nagar', 'Saket', 'AIIMS', 'Dilli Haat - INA', 'Mandi House',
  'Central Secretariat', 'Vishwavidyalaya', 'Millennium City Centre Gurugram', 'Noida Sector 18', 'Anand Vihar', 'Vaishali',
  'Janakpuri West', 'Rajouri Garden', 'Kalkaji Mandir', 'Nehru Place', 'Qutab Minar', 'IGI Airport', 'Mayur Vihar-I',
  'Sarojini Nagar', 'Inderlok', 'Netaji Subhash Place'];
const station = () => (chance(0.35) ? pick(POPULAR) : pick(STATIONS));

// ---------- How a station name looks after speech recognition, in English letters ----------
const SOUND_SWAPS = [
  [/ee/g, 'i'], [/i(?=[^aeiou])/g, 'ee'], [/oo/g, 'u'], [/u(?=[^aeiou])/g, 'oo'], [/aa/g, 'a'], [/chowk/g, 'chauk'],
  [/chowk/g, 'chok'], [/vihar/g, 'bihar'], [/nagar/g, 'nagr'], [/kh/g, 'k'], [/sh/g, 's'], [/w/g, 'v'], [/v/g, 'w'],
  [/q/g, 'k'], [/z/g, 'j'], [/ph/g, 'f'], [/th/g, 't'], [/dh/g, 'd'], [/au/g, 'o'], [/ai/g, 'e'], [/ck/g, 'k'],
];
const NUM_WORDS = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 8: 'eight', 9: 'nine', 10: 'ten', 11: 'eleven', 12: 'twelve',
  13: 'thirteen', 14: 'fourteen', 15: 'fifteen', 16: 'sixteen', 18: 'eighteen', 19: 'nineteen', 21: 'twenty one', 25: 'twenty five',
  28: 'twenty eight', 34: 'thirty four', 52: 'fifty two', 59: 'fifty nine', 61: 'sixty one', 62: 'sixty two' };

function spokenRoman(name) {
  const aliases = metro.aliases[name] || [];
  let s = chance(0.25) && aliases.length ? pick(aliases) : name;
  s = s.replace(/\s*\(.*?\)/g, '');
  if (chance(0.5)) s = s.split(/\s+-\s+/)[chance(0.8) ? 0 : 1] || s;
  if (chance(0.7)) s = s.toLowerCase();
  s = s.replace(/[.,]/g, '').replace(/-/g, chance(0.5) ? ' ' : '');
  if (chance(0.3)) s = s.replace(/\b(\d+)\b/g, (n) => NUM_WORDS[n] || n);
  if (chance(0.2)) s = s.replace(/sector/i, 'sec');
  if (chance(0.2)) s = s.replace(/-I$| I$/, chance(0.5) ? ' phase 1' : ' one');
  if (chance(0.45)) {
    for (let i = 0; i < (chance(0.3) ? 2 : 1); i++) {
      const [re, to] = pick(SOUND_SWAPS);
      const next = s.replace(re, to);
      if (next !== s) { s = next; break; }
    }
  }
  if (chance(0.08) && s.length > 6) {
    const i = 2 + Math.floor(rand() * (s.length - 4));
    s = s.slice(0, i) + s.slice(i + 1);
  }
  if (chance(0.12)) s += pick([' station', ' metro station', ' metro']);
  return s;
}

// ---------- The station name written in an Indian script, as people really type it ----------
function spokenNative(name, script) {
  let s = convert(HINDI_NAMES[name], script);
  s = s.replace(/\s*\(.*?\)/g, '');
  if (chance(0.4)) s = s.split(/\s+-\s+/)[0];
  if (chance(0.5)) s = s.replace(/[़়਼઼]/g, ''); // people often skip the nukta dot
  if (chance(0.15)) s = s.replace(/[ँंঁংਁਂੰ]/g, ''); // or the nasal mark
  if (script === 'bengali' && chance(0.5)) s = s.replace(/চৌক/g, 'চক'); // "chowk" is usually written চক
  if (chance(0.1)) s = s.replace(/\s+/g, '');
  return s;
}

// In a native-script sentence, the station is usually in that script, sometimes in English letters
const stationIn = (name, lang, form) =>
  form === 'native' && (chance(0.7) || lang === 'hi' || lang === 'mr') && chance(0.9) ? spokenNative(name, LANGS[lang].script) : spokenRoman(name);

// ---------- Which language and kind of sentence ----------
const WEIGHTS = { en: 13, hi: 19, mr: 8.5, bn: 8.5, ta: 8.5, te: 8.5, gu: 8.5, pa: 8.5, kn: 8.5, ml: 8.5 };
const LANG_LIST = Object.entries(WEIGHTS).flatMap(([l, w]) => Array(Math.round(w * 2)).fill(l));
const KINDS = ['full', 'full', 'full', 'to', 'to', 'from', 'count', 'toCount', 'fare', 'fareOnly', 'confirm', 'confirm', 'cancel', 'swap', 'unknown'];

// Hold out the last "full" and last "to" sentence of every language (both scripts) for the test set
const isHeldOut = (lang, form, kind, i) => (kind === 'full' || kind === 'to') && i === LANGS[lang][form][kind].length - 1;

const FILLERS = { en: ['', '', '', 'um ', 'uh ', 'so ', 'okay '], hi: ['', '', '', 'acha ', 'bhaiya ', 'haan toh '], other: ['', '', '', 'umm '] };

function makeExample(split, forceLang) {
  const lang = forceLang || pick(LANG_LIST);
  const L = LANGS[lang];
  const form = L.native && chance(lang === 'hi' ? 0.3 : 0.5) ? 'native' : 'roman';
  const kind = pick(KINDS);
  const list = L[form][kind] || L.roman[kind];
  const usable = list.map((t, i) => [t, i]).filter(([, i]) => (split === 'test' ? true : !isHeldOut(lang, L[form][kind] ? form : 'roman', kind, i)));
  let [tpl] = pick(usable);
  if (split === 'test' && (kind === 'full' || kind === 'to') && chance(0.5)) tpl = list[list.length - 1]; // lean on held-out patterns
  const [text, fixed] = Array.isArray(tpl) ? tpl : [tpl, {}];

  const A = station();
  let B = station();
  while (B === A) B = station();
  const nums = (form === 'native' && L.numbers.native) || L.numbers.roman;
  const [n, nWord] = pick(nums);

  const state = { from: null, to: null, count: 1 };
  if (['to', 'count', 'fareOnly', 'confirm', 'cancel', 'swap', 'unknown', 'toCount'].includes(kind) && chance(0.7)) state.from = station();
  if (['from', 'count', 'fareOnly', 'confirm', 'cancel', 'swap'].includes(kind) && chance(0.8)) state.to = station();
  if (chance(0.25)) state.count = 1 + Math.floor(rand() * 4);
  const langHint = chance(0.8) ? lang : 'auto';

  const filler = form === 'roman' ? pick(FILLERS[lang] || FILLERS.other) : '';
  const said = (filler + text).replace('{A}', stationIn(A, lang, form)).replace('{B}', stationIn(B, lang, form)).replace('{N}', nWord);

  const out = { intent: 'book', from: null, to: null, count: null };
  if (text.includes('{A}')) out.from = A;
  if (text.includes('{B}')) out.to = B;
  if (text.includes('{N}')) out.count = n;
  if (fixed.count) out.count = fixed.count;
  out.intent = { fare: 'fare', fareOnly: 'fare', confirm: 'confirm', cancel: 'cancel', swap: 'swap', unknown: 'unknown' }[kind] || 'book';

  const row = {
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: `state: from=${state.from ?? 'none'}; to=${state.to ?? 'none'}; count=${state.count}; lang=${langHint}\nsaid: ${said}` },
      { role: 'assistant', content: JSON.stringify(out) },
    ],
  };
  if (split === 'test') row.meta = { lang, form };
  return row;
}

const outDir = path.join(__dirname, 'data');
fs.mkdirSync(outDir, { recursive: true });
const seen = new Set();
function build(split, n, forceLangs) {
  const rows = [];
  while (rows.length < n) {
    const lang = forceLangs ? forceLangs[rows.length % forceLangs.length] : null;
    const ex = makeExample(split, lang);
    const k = ex.messages[1].content;
    if (seen.has(k)) continue;
    seen.add(k);
    rows.push(JSON.stringify(ex));
  }
  fs.writeFileSync(path.join(outDir, `${split}.jsonl`), rows.join('\n') + '\n');
  console.log(`${split}: ${rows.length} examples`);
}
build('train', 10000);
build('val', 400);
build('test', 1000, Object.keys(LANGS)); // 100 per language
fs.writeFileSync(path.join(outDir, 'system-prompt.txt'), SYSTEM);
