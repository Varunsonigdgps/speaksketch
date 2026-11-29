// Converts Devanagari (Hindi) text to other Indian scripts.
// Most Indian scripts follow the same letter order in Unicode, so a letter's position in the
// Devanagari block maps to the same position in the target block. Letters a script doesn't have
// are replaced by the closest one. Tamil has no aspirated or voiced consonants, so it gets a table.
// Output is a machine transliteration: readable and searchable, but not always the spelling a
// native writer would choose.

const OFFSET = { bengali: 0x80, gurmukhi: 0x100, gujarati: 0x180, telugu: 0x300, kannada: 0x380, malayalam: 0x400 };
const SCRIPT_RE = {
  devanagari: /\p{Script=Devanagari}/u, bengali: /\p{Script=Bengali}/u, gurmukhi: /\p{Script=Gurmukhi}/u,
  gujarati: /\p{Script=Gujarati}/u, telugu: /\p{Script=Telugu}/u, kannada: /\p{Script=Kannada}/u,
  malayalam: /\p{Script=Malayalam}/u, tamil: /\p{Script=Tamil}/u,
};

// Precomposed nukta letters -> base + nukta, so every script handles them the same way
const DECOMPOSE = { 'क़': 'क़', 'ख़': 'ख़', 'ग़': 'ग़', 'ज़': 'ज़', 'ड़': 'ड़', 'ढ़': 'ढ़', 'फ़': 'फ़', 'य़': 'य़' };

// Per-script replacements for Devanagari letters the target script lacks (applied before the offset)
const FIX = {
  bengali: { 'व': 'ব', 'ऑ': 'অ', 'ॉ': 'ো', 'ॅ': 'ে', 'ऍ': 'এ' },
  gurmukhi: { 'ष': 'ਸ਼', 'ऑ': 'ਔ', 'ॉ': 'ੋ', 'ॅ': 'ੇ', 'ऋ': 'ਰਿ', 'ृ': '੍ਰਿ', 'ः': '', 'ऐ': 'ਐ', 'ऍ': 'ਏ' },
  gujarati: { 'ऍ': 'એ' },
  telugu: { 'ऑ': 'ఆ', 'ॉ': 'ా', 'ॅ': 'ే', 'ऍ': 'ఏ', '़': '' },
  kannada: { 'ऑ': 'ಆ', 'ॉ': 'ಾ', 'ॅ': 'ೇ', 'ऍ': 'ಏ', '़': '' },
  malayalam: { 'ऑ': 'ആ', 'ॉ': 'ാ', 'ॅ': 'േ', 'ऍ': 'ഏ', '़': '' },
};

const TAMIL = {
  'अ': 'அ', 'आ': 'ஆ', 'इ': 'இ', 'ई': 'ஈ', 'उ': 'உ', 'ऊ': 'ஊ', 'ऋ': 'ரு', 'ए': 'ஏ', 'ऐ': 'ஐ', 'ओ': 'ஓ', 'औ': 'ஔ', 'ऑ': 'ஆ', 'ऍ': 'ஏ',
  'क': 'க', 'ख': 'க', 'ग': 'க', 'घ': 'க', 'ङ': 'ங', 'च': 'ச', 'छ': 'ச', 'ज': 'ஜ', 'झ': 'ஜ', 'ञ': 'ஞ',
  'ट': 'ட', 'ठ': 'ட', 'ड': 'ட', 'ढ': 'ட', 'ण': 'ண', 'त': 'த', 'थ': 'த', 'द': 'த', 'ध': 'த', 'न': 'ன',
  'प': 'ப', 'फ': 'ப', 'ब': 'ப', 'भ': 'ப', 'म': 'ம', 'य': 'ய', 'र': 'ர', 'ल': 'ல', 'ळ': 'ள', 'व': 'வ',
  'श': 'ஷ', 'ष': 'ஷ', 'स': 'ஸ', 'ह': 'ஹ',
  'ा': 'ா', 'ि': 'ி', 'ी': 'ீ', 'ु': 'ு', 'ू': 'ூ', 'ृ': '்ரு', 'े': 'ே', 'ै': 'ை', 'ो': 'ோ', 'ौ': 'ௌ', 'ॉ': 'ா', 'ॅ': 'ே',
  '्': '்', 'ं': 'ம்', 'ँ': 'ம்', 'ः': '', '़': '',
};

function toTamil(text) {
  let out = '';
  const chars = [...text];
  chars.forEach((ch, i) => {
    // "न" starts a word as ந, elsewhere ன
    if (ch === 'न' && (i === 0 || /\s|-|\(/.test(chars[i - 1]))) out += 'ந';
    else out += TAMIL[ch] ?? ch;
  });
  return out;
}

const CONSONANT = '[\\u0915-\\u0939]';
// Hindi drops the vowel at the end of "chowk"; Tamil, Telugu, Kannada and Malayalam would read it as
// "chowka", so word-final consonants get an explicit virama there.
const finalVirama = (t) => t.replace(new RegExp(`(${CONSONANT}\\u093C?)(?=$|[\\s\\-(),.])`, 'g'), '$1्');
// "आनंद" is written "আনন্দ" / "ஆனந்த" / "ആനന്ദ": the dot becomes the matching nasal letter
const NASAL = [['[क-घ]', 'ङ'], ['[च-झ]', 'ञ'], ['[ट-ढ]', 'ण'], ['[त-ध]', 'न'], ['[प-भ]', 'म']];
const nasalise = (t) => NASAL.reduce((s, [cls, n]) => s.replace(new RegExp(`ं(?=${cls})`, 'g'), `${n}्`), t);
// Punjabi doesn't stack consonants: doubled ones get the addak sign, other half-letters are dropped
function gurmukhiClusters(t) {
  return t
    .replace(/([ਕ-ਹ])੍\1/g, 'ੱ$1')
    .replace(/੍(?![ਰਵਹ])/g, '')
    // nasal after a short vowel is a tippi (ਆਨੰਦ), after a long one a bindi (ਚਾਂਦਨੀ)
    .replace(/([ਕ-ਹਿੁ])ਂ/g, '$1ੰ');
}

function convert(dev, script) {
  if (script === 'devanagari') return dev;
  let text = [...dev].map((c) => DECOMPOSE[c] ?? c).join('');
  if (['bengali', 'tamil', 'malayalam'].includes(script)) text = nasalise(text);
  if (['tamil', 'telugu', 'kannada', 'malayalam'].includes(script)) text = finalVirama(text);
  if (script === 'tamil') return toTamil(text);
  if (script === 'malayalam') text = text.replace(/ौ/g, 'ൗ');
  const fix = FIX[script] || {};
  const off = OFFSET[script];
  let out = '';
  for (const ch of text) {
    if (ch in fix) {
      out += fix[ch];
      continue;
    }
    const code = ch.codePointAt(0);
    if (code >= 0x0900 && code <= 0x097f && code !== 0x0964 && code !== 0x0965) {
      const mapped = String.fromCodePoint(code + off);
      out += SCRIPT_RE[script].test(mapped) ? mapped : ''; // drop anything the script can't show
    } else out += ch;
  }
  return script === 'gurmukhi' ? gurmukhiClusters(out) : out;
}

// Which script a piece of text is written in (null for Latin / unknown)
function detectScript(text) {
  for (const [name, re] of Object.entries(SCRIPT_RE)) if (re.test(text)) return name;
  return null;
}

module.exports = { convert, detectScript, SCRIPTS: Object.keys(SCRIPT_RE) };
