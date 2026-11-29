// Turns spoken ideas into pitches. Tries each AI provider that has a key, in order:
// Google Gemini (GEMINI_API_KEY), then Groq (GROQ_API_KEY). If none is set, or all
// fail, it falls back to simple built-in rules so the demo still works end to end.
const demo = require('./demo');

const GEMINI_KEY = process.env.GEMINI_API_KEY || '';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest';
const GROQ_KEY = process.env.GROQ_API_KEY || '';
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

// Backup Groq model with its own free-tier rate limit, used if the main one is busy
const GROQ_BACKUP_MODEL = process.env.GROQ_BACKUP_MODEL || 'openai/gpt-oss-20b';

const PROVIDERS = [
  GEMINI_KEY && { name: 'gemini', model: GEMINI_MODEL, call: (s, i, t) => callGemini(s, i, t) },
  GROQ_KEY && { name: 'groq', model: GROQ_MODEL, call: (s, i, t) => callGroq(s, i, GROQ_MODEL, t) },
  GROQ_KEY && GROQ_BACKUP_MODEL && GROQ_BACKUP_MODEL !== GROQ_MODEL &&
    { name: 'groq', model: GROQ_BACKUP_MODEL, call: (s, i, t) => callGroq(s, i, GROQ_BACKUP_MODEL, t) },
].filter(Boolean);

const mode = () => (PROVIDERS.length ? [...new Set(PROVIDERS.map((p) => p.name))].join('+') : 'demo');
const modelName = () => (PROVIDERS.length ? PROVIDERS.map((p) => p.model).join(', ') : 'built-in rules');

const LANG_NOTE = `Language codes: "en" English, "hinglish" Hindi-English in Roman letters, "hi" Hindi in Devanagari,
"tanglish" Tamil-English in Roman letters, "ta" Tamil script, "te" Telugu script, "mr" Marathi in Devanagari.`;

const UNDERSTAND_PROMPT = `You help Indian students, home business owners and shopkeepers turn a spoken idea into a pitch.
The input is a speech transcript. It may mix Hindi, Tamil, Telugu, Marathi and English, contain filler words
("na", "matlab", "basically") and contain speech recognition mistakes. Read past the mistakes.

Extract four points, each one short sentence in simple English:
- who: the customers or users who HAVE the problem and will use the product
  (not the people providing the service; e.g. for "connect tiffin aunties to office workers", who = "Office workers")
- problem: the problem they have
- fix: how the idea fixes it (mention the providers here, e.g. "Home cooks deliver daily tiffins")
- money: how it earns money, ONLY if the speaker actually said it (fee, commission, subscription, ads, price...)
Use null for anything the speaker did not say. Never invent or assume facts: an app that "sells" things does not
mean the speaker said how the app earns, so money stays null.
If "previous" points are given, keep them and merge the new answer into the point named in "answeringFor".
If "correction" is true, the transcript corrects the previous understanding (e.g. "Not offices, colleges also"
means the users are offices AND colleges, so it changes "who"): change ONLY the point(s) it corrects,
keep everything else word for word, and keep the previous title.

Also return:
- title: ALWAYS a catchy 1-2 word product name, never null. Use the speaker's own name if they gave one,
  otherwise invent one that fits, e.g. "DabbaDost", "BookBazaar", "PadhaiPal"
- summary: one English sentence under 15 words
- language: the speaker's main language mix. ${LANG_NOTE}
- missing: list of point names that are still null, excluding any listed in "skipped"
- followUp: if "missing" is not empty, ONE short question (under 12 words) about the first missing point,
  in the speaker's own language mix (e.g. Hinglish: "Aur paisa kaise aayega? Commission ya monthly fee?";
  Tanglish uses Tamil words like "epdi", "enna", "yaarukku", never Telugu or Hindi words). Otherwise null.
- confirmLine: a friendly spoken read-back under 20 words in the speaker's language mix that names the title and
  restates the idea in a few words, then asks if it's right. E.g. Hinglish: "Toh, DabbaDost: ghar ka tiffin office walon
  tak, daily subscription pe. Sahi hai?" English: "So, BookBazaar: seniors sell old books to juniors in hostels. Right?"

Return only JSON: {"title","summary","points":{"who","problem","fix","money"},"language","missing","followUp","confirmLine"}`;

const PITCH_PROMPT = `You write short, punchy video pitch storyboards for Indian students and small businesses.
Given a title, summary and four points, write the scenes of a narrated pitch.
- lengthSeconds 60: exactly 6 scenes with types in this order: hook, pain, fix, demo, money, ask
- lengthSeconds 30: exactly 5 scenes: hook, pain, fix, money, ask
- seconds per scene must add up to lengthSeconds
- onScreen: at most 8 words, in English
- narration: at most 25 words, warm and simple, written in the requested narration language. ${LANG_NOTE}
- emoji: one emoji that pictures the scene
- visual: a 6-12 word description of a flat illustration for the scene, in English
- color: a soft pastel background hex colour
Use only facts from the points; where a point is null, keep the scene general rather than inventing numbers.
Return only JSON: {"title","lengthSeconds","language","scenes":[{"id","type","onScreen","narration","seconds","emoji","visual","color"}]}
Scene ids are "s1", "s2", ... in order.`;

const EDIT_PROMPT = `You edit a pitch storyboard from one spoken change request. The request may be in English, Hinglish,
Tanglish, Hindi, Tamil, Telugu or Marathi and may contain speech recognition mistakes.
"selectedId" is the scene the user last tapped (or null). "isko", "isse", "this", "it", "idhu" mean that scene.
"Scene 3", "teesra scene", "last scene", "pehla scene", "ending" name scenes directly.
Speech recognition often mishears these: "seen", "sean", "scin", "sin" mean "scene"; "tree" means three,
"to"/"too" mean two, "for" means four, "won" means one. So "seen tree ko short karo" = shorten scene 3.

Pick exactly ONE action:
rewrite (change words or tone of scenes), redraw (change a scene's emoji/visual/colour), shorten, lengthen,
move (reorder scenes), delete, add (new scene), language (change narration language of all scenes),
undo, play, share, unknown.

Rules:
- If the request changes "everything" or names no scene and is about tone, length or language, apply it to all scenes.
- If the action needs one specific scene (delete, redraw, move, or a rewrite of "this") and no scene is
  selected or named, set needsScene true, pitch null, clarify "Which scene? Tap it or say the number."
- confidence: 0 to 1, how sure you are of the action and the scenes.
- If confidence < 0.7, set pitch null and clarify to one short question offering the two likeliest options.
- undo, play, share: pitch null (the app handles them).
- Otherwise return the FULL updated pitch, keeping the same JSON shape, ids for unchanged scenes, onScreen <= 8 words,
  narration <= 25 words, seconds adding up to lengthSeconds (unless the user asked for a new total length).
- reply: under 10 words in English describing what changed, e.g. "Made scene 2 more emotional."

Return only JSON: {"action","targetIds":[],"needsScene","confidence","clarify","reply","pitch"}`;

async function callGemini(system, input, temperature = 0.6) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
      generationConfig: { responseMimeType: 'application/json', temperature },
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw httpError('Gemini', res.status, await res.text());
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  return parseJson(text);
}

// Groq: OpenAI-compatible chat API with a free tier (https://console.groq.com)
async function callGroq(system, input, model, temperature = 0.6) {
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${GROQ_KEY}` },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify(input) },
      ],
      response_format: { type: 'json_object' },
      temperature,
      // gpt-oss models "think" first; keep that short so replies stay fast
      ...(model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw httpError('Groq', res.status, await res.text());
  const data = await res.json();
  return parseJson(data?.choices?.[0]?.message?.content || '');
}

function httpError(name, status, body) {
  const err = new Error(`${name} ${status}: ${String(body).slice(0, 300).replace(/\s+/g, ' ')}`);
  // Bad key, no access or unknown model won't fix itself on a retry; rate limits and outages might.
  err.retryable = status === 429 || status >= 500;
  // Rate limits say how long to wait, e.g. "Please try again in 3.5s"
  const wait = String(body).match(/try again in ([\d.]+)s/i);
  err.waitMs = wait ? Math.ceil(Number(wait[1]) * 1000) + 200 : status === 429 ? 2000 : 0;
  return err;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const parseJson = (text) => JSON.parse(String(text).trim().replace(/^```(json)?\s*|\s*```$/g, ''));

// Try each provider (up to twice if the error is temporary); if all fail, use the built-in rules.
// A short rate-limit pause (up to 6 s) is waited out; a longer one moves on to the next provider.
async function withFallback(system, input, demoFn, temperature = 0.6) {
  if (!PROVIDERS.length) return { ...demoFn(input), source: 'demo' };
  for (const p of PROVIDERS) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return { ...(await p.call(system, input, temperature)), source: p.name, model: p.model };
      } catch (err) {
        console.warn(`${p.name} (${p.model}) attempt ${attempt} failed: ${err.message.slice(0, 160)}`);
        if (err.retryable === false || attempt === 2) break;
        if (err.waitMs > 6000) break;
        if (err.waitMs) await sleep(err.waitMs);
      }
    }
  }
  return { ...demoFn(input), source: 'fallback' };
}

const clean = (s, max = 4000) => String(s || '').slice(0, max);

module.exports = {
  mode,
  modelName,
  // Generic JSON call through the same providers and fallback chain (used by the metro ticket parser)
  complete: withFallback,

  understand: async (body) => {
    const input = {
      transcript: clean(body.transcript),
      previous: body.previous || null,
      answeringFor: body.answeringFor || null,
      correction: Boolean(body.correction),
      skipped: Array.isArray(body.skipped) ? body.skipped : [],
    };
    const out = await withFallback(UNDERSTAND_PROMPT, input, demo.understand);
    // Never leave the idea without a name or the user without a read-back
    out.title = out.title || input.previous?.title || demo.understand(input).title;
    out.points = { who: null, problem: null, fix: null, money: null, ...(out.points || {}) };
    // Work out what's missing ourselves rather than trusting the model, and never re-ask a skipped point
    const empty = (v) => !v || /^(null|none|n\/a|not mentioned|unknown)$/i.test(String(v).trim());
    for (const k of Object.keys(out.points)) if (empty(out.points[k])) out.points[k] = null;
    out.missing = ['who', 'problem', 'fix', 'money'].filter((k) => !out.points[k] && !input.skipped.includes(k));
    const askingAbout = (q) =>
      /paisa|money|earn|kamay|revenue|panam|dabbu|commission|fee/i.test(q) ? 'money'
        : /problem|dikkat|samasya|pirachan/i.test(q) ? 'problem'
        : /kiske|who|yaar|evaru|kon/i.test(q) ? 'who' : 'fix';
    if (!out.missing.length) out.followUp = null;
    else if (!out.followUp || askingAbout(out.followUp) !== out.missing[0]) {
      out.followUp = demo.question(out.language, out.missing[0]);
    }
    out.confirmLine = out.confirmLine || `So, ${out.title}: ${out.summary || ''} Right?`;
    return out;
  },

  pitch: async (body) => {
    const input = {
      title: clean(body.title, 80),
      summary: clean(body.summary, 300),
      points: body.points || {},
      lengthSeconds: Number(body.lengthSeconds) === 30 ? 30 : 60,
      language: body.language || 'en',
    };
    const out = await withFallback(PITCH_PROMPT, input, demo.pitch);
    return demo.normalisePitch(out, input);
  },

  edit: async (body) => {
    const input = {
      command: fixMisheardScenes(clean(body.command, 500)),
      selectedId: body.selectedId || null,
      pitch: body.pitch,
    };
    const out = await withFallback(EDIT_PROMPT, input, demo.edit, 0.2);
    if (out.pitch) out.pitch = demo.normalisePitch(out.pitch, out.pitch);
    if (out.action === 'shorten' && out.pitch && body.pitch?.scenes) enforceShorter(out, body.pitch);
    return out;
  },
};

// Speech recognition hears "scene three" as "seen tree" and similar; fix that before the model reads it.
const NUM = { one: 1, won: 1, two: 2, to: 2, too: 2, three: 3, tree: 3, four: 4, for: 4, five: 5, six: 6, seven: 7 };
function fixMisheardScenes(cmd) {
  const num = (_, n) => `scene ${NUM[n.toLowerCase()] || n}`;
  return cmd
    // a misheard "scene" plus any number-sounding word: "seen tree", "sean to"
    .replace(/\b(?:seen|sean|scin|seene)\s+(one|won|two|to|too|three|tree|four|for|five|six|seven|\d)\b/gi, num)
    // a correctly heard "scene" plus a misheard number; "to"/"for" stay as normal words here ("move scene to the end")
    .replace(/\bscene\s+(won|tree)\b/gi, num);
}

// If the model says it shortened a scene but the words didn't get shorter, trim them ourselves.
function enforceShorter(out, before) {
  const count = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
  const ids = out.targetIds?.length ? out.targetIds : out.pitch.scenes.map((s) => s.id);
  for (const id of ids) {
    const old = before.scenes.find((s) => s.id === id);
    const now = out.pitch.scenes.find((s) => s.id === id);
    if (!old || !now || count(now.narration) < count(old.narration)) continue;
    const keep = Math.max(6, Math.ceil(count(old.narration) * 0.6));
    const first = old.narration.split(/(?<=[.!?])\s+/)[0];
    now.narration = count(first) <= keep ? first : old.narration.split(/\s+/).slice(0, keep).join(' ').replace(/[,;:]?$/, '.');
    now.seconds = Math.max(3, Math.round(old.seconds * 0.7));
  }
}
