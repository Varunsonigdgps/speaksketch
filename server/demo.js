// Built-in rules used when there is no Gemini key (or Gemini is down).
// They are deliberately simple: good enough to show the full voice flow in a demo.

const POINTS = ['who', 'problem', 'fix', 'money'];

const QUESTIONS = {
  en: {
    who: 'Who will use this?',
    problem: 'What problem does it solve?',
    fix: 'How does your idea fix it?',
    money: 'How will it earn money?',
  },
  hinglish: {
    who: 'Ye kiske liye hai?',
    problem: 'Isse kaunsi problem solve hogi?',
    fix: 'Aapka idea ise kaise solve karta hai?',
    money: 'Aur paisa kaise aayega? Commission ya monthly fee?',
  },
  tanglish: {
    who: 'Idhu yaarukku?',
    problem: 'Idhu enna problem solve pannum?',
    fix: 'Unga idea adha epdi solve pannum?',
    money: 'Panam epdi varum? Commission-a, monthly fee-a?',
  },
};

const FILLERS = /\b(um+|uh+|hmm+|so basically|basically|matlab|na|you know|like|actually)\b[,.]?\s*/gi;

function detectLanguage(text) {
  if (/[ऀ-ॿ]/.test(text)) return 'hi';
  if (/[஀-௿]/.test(text)) return 'ta';
  if (/[ఀ-౿]/.test(text)) return 'te';
  if (/\b(oru|idhu|enna|pannu|pannum|illa|naan|unga|epdi|venum)\b/i.test(text)) return 'tanglish';
  if (/\b(hai|mera|meri|hum|ka|ki|ko|nahi|aur|kya|karna|wala|wali|walon|ke|se|mein|bhi)\b/i.test(text)) return 'hinglish';
  return 'en';
}

const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean);
const trimWords = (s, n) => {
  const w = words(s);
  return w.length <= n ? w.join(' ') : w.slice(0, n).join(' ') + '…';
};
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const tidy = (s) => cap(String(s || '').replace(FILLERS, '').replace(/\s+/g, ' ').trim());

function clauseWith(text, re) {
  const parts = text.split(/[.,;!?]|\b(?:aur|and|but|lekin|par)\b/i);
  const hit = parts.find((p) => re.test(p));
  return hit ? tidy(hit) : null;
}

// Who has the problem: the people the idea serves, checked in this order
const USERS = [
  [/college students?|students?|hostel/i, 'College students'],
  [/office (workers|walon|log|wale)|offices?|employees/i, 'Office workers'],
  [/parents|mummy|mothers/i, 'Parents'],
  [/farmers?|kisan/i, 'Farmers'],
  [/shop ?owners?|shopkeepers?|dukaan/i, 'Shop owners'],
  [/teachers?|tutors?/i, 'Teachers'],
  [/creators?|youtubers?/i, 'Creators'],
  [/women|aunties|housewives/i, 'Women at home'],
];

// The idea itself, without "so basically mera idea hai ki" and similar openers
function ideaSentence(text) {
  const first = String(text).split(/[.!?]/)[0];
  const body = first.replace(/^\s*(so\s+)?(basically\s+)?(mera|humara|hamara|my|our)\s+idea\s+(hai\s+ki|hai|is\s+(to|that)?)\s*/i, '');
  return trimWords(tidy(body), 18);
}

function guessTitle(text) {
  const named = text.match(/\b(?:called|naam|name is|naam hai)\s+["']?([A-Z][\w-]+)/i);
  if (named) return cap(named[1]);
  if (/tiffin|dabba|khana|food|meal/i.test(text)) return 'DabbaDost';
  if (/book|notes|kitab/i.test(text)) return 'BookBazaar';
  if (/tailor|stitch|silai/i.test(text)) return 'SilaiSathi';
  if (/tuition|teach|padhai|class/i.test(text)) return 'PadhaiPal';
  return 'MyIdea';
}

const WHO_RE = /\b(college students?|colleges?|students?|aunties|housewives|women|farmers|shop ?owners?|shopkeepers?|teachers?|parents|office (?:workers|walon|log)|offices?|kids|creators?|bakers?|tailors?|drivers?)\b/i;
const MONEY_RE = /(paisa|fee|commission|subscription|rupees|₹|\brs\b|price|charge|\bads?\b|monthly)/i;
const PROBLEM_RE = /(problem|dikkat|mushkil|struggle|hard|difficult|can't|cannot|nahi milta|time lagta|expensive|mehenga|waste)/i;

function understand({ transcript, previous, answeringFor, correction, skipped = [] }) {
  const text = String(transcript || '');
  const language = previous?.language || detectLanguage(text);
  const points = { who: null, problem: null, fix: null, money: null, ...(previous?.points || {}) };

  if (correction && previous) {
    // Change only the point the correction is about. Ignore the negated part: "Not offices, colleges also".
    const positive = text.replace(/\b(not|nahi|nahin|illa)\s+(just\s+|only\s+|sirf\s+)?[\w-]+/gi, ' ');
    const target = MONEY_RE.test(positive) ? 'money' : WHO_RE.test(positive) ? 'who' : PROBLEM_RE.test(positive) ? 'problem' : 'fix';
    if (target === 'who') {
      const add = cap(positive.match(WHO_RE)[1].toLowerCase());
      points.who = /\b(also|bhi|too)\b/i.test(text) && points.who ? `${points.who} and ${add.toLowerCase()}` : add;
    } else {
      points[target] = tidy(positive);
    }
  } else if (answeringFor && POINTS.includes(answeringFor)) {
    points[answeringFor] = tidy(text) || null;
  } else {
    const who = USERS.find(([re]) => re.test(text));
    points.who = who ? who[1] : points.who;
    points.problem = clauseWith(text, PROBLEM_RE) || points.problem;
    points.money = clauseWith(text, MONEY_RE) || points.money;
    points.fix = points.fix || ideaSentence(text) || null;
  }

  const title = previous?.title || guessTitle(text);
  const missing = POINTS.filter((p) => !points[p] && !skipped.includes(p));
  const q = QUESTIONS[language] || QUESTIONS.en;
  const followUp = missing.length ? q[missing[0]] : null;
  const summary = trimWords(points.fix || tidy(text), 14);
  const short = trimWords(points.fix || '', 10).replace(/[,;:\s]*$/, '');
  const line = /[.…!?]$/.test(short) ? short : `${short}.`;
  const confirmLine = language === 'hinglish' ? `Toh, ${title}: ${line} Sahi hai?` : `So, ${title}: ${line} Right?`;

  return { title, summary, points, language, missing, followUp, confirmLine };
}

const STYLE = {
  hook: { emoji: '💡', color: '#FFE8A3', onScreen: (t) => `Meet ${t}` },
  pain: { emoji: '😓', color: '#FFD3CF', onScreen: () => 'The everyday problem' },
  fix: { emoji: '✨', color: '#CDEBD8', onScreen: (t) => `${t} fixes it` },
  demo: { emoji: '📱', color: '#D4E4FF', onScreen: () => 'How it works' },
  money: { emoji: '💰', color: '#E6D9FF', onScreen: () => 'How we earn' },
  ask: { emoji: '🚀', color: '#FFDDB8', onScreen: () => 'Build it with us' },
};

function pitch({ title = 'MyIdea', points = {}, lengthSeconds = 60, language = 'en' }) {
  const who = points.who || 'people';
  const narration = {
    hook: `What if ${who.toLowerCase()} never had to worry about this again? Meet ${title}.`,
    pain: points.problem || `Right now, ${who.toLowerCase()} lose time and money because there is no simple way to do this.`,
    fix: `${title} fixes this. ${points.fix || ''}`,
    demo: `Open ${title}, say what you need, and it is sorted in minutes. No forms, no hassle.`,
    money: points.money || 'We earn a small fee on every order, so we grow when our users grow.',
    ask: `Help us take ${title} to every city. Let's build it together.`,
  };
  const types = lengthSeconds === 30 ? ['hook', 'pain', 'fix', 'money', 'ask'] : ['hook', 'pain', 'fix', 'demo', 'money', 'ask'];
  const scenes = types.map((type, i) => ({
    id: `s${i + 1}`,
    type,
    onScreen: STYLE[type].onScreen(title),
    narration: trimWords(narration[type], 25),
    seconds: 0,
    emoji: STYLE[type].emoji,
    visual: {
      hook: `${who} looking up, curious, bright light bulb above`,
      pain: `${who} looking tired and stuck with the problem`,
      fix: `${title} app on a phone solving it, happy faces`,
      demo: 'Hand holding a phone, three simple steps on screen',
      money: 'Coins flowing into a small piggy bank',
      ask: 'Team waving, rocket launching from a phone',
    }[type],
    color: STYLE[type].color,
  }));
  return { title, lengthSeconds, language, scenes };
}

// Make any pitch (from Gemini or the rules) safe to render: limits, ids, timings.
function normalisePitch(p, input = {}) {
  const lengthSeconds = Number(p.lengthSeconds || input.lengthSeconds) || 60;
  const scenes = (Array.isArray(p.scenes) ? p.scenes : []).slice(0, 8).map((s, i) => ({
    id: String(s.id || `s${i + 1}`),
    type: String(s.type || 'scene'),
    onScreen: trimWords(s.onScreen || '', 8),
    narration: trimWords(s.narration || '', 30),
    seconds: Math.max(2, Number(s.seconds) || 0),
    emoji: String(s.emoji || '🎬').slice(0, 8),
    visual: String(s.visual || ''),
    color: /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : '#E8E4DA',
  }));
  const total = scenes.reduce((a, s) => a + s.seconds, 0);
  if (scenes.length && Math.abs(total - lengthSeconds) > 2) {
    const each = Math.floor(lengthSeconds / scenes.length);
    scenes.forEach((s, i) => (s.seconds = i === scenes.length - 1 ? lengthSeconds - each * (scenes.length - 1) : each));
  }
  return {
    title: String(p.title || input.title || 'My pitch'),
    lengthSeconds,
    language: p.language || input.language || 'en',
    scenes,
    source: p.source,
    model: p.model,
  };
}

// ---- Change requests ----
const ORDINALS = { pehla: 1, pehli: 1, first: 1, dusra: 2, dusri: 2, second: 2, teesra: 3, teesri: 3, third: 3, fourth: 4, chautha: 4, fifth: 5 };

function findScene(cmd, scenes) {
  const n = cmd.match(/scene\s*(\d)|(\d)\s*(?:st|nd|rd|th)?\s*scene/i);
  if (n) return scenes[Number(n[1] || n[2]) - 1]?.id || null;
  for (const [word, idx] of Object.entries(ORDINALS)) if (new RegExp(`\\b${word}\\b`, 'i').test(cmd)) return scenes[idx - 1]?.id || null;
  if (/\b(last|aakhri|akhri|ending|end)\b/i.test(cmd)) return scenes[scenes.length - 1]?.id || null;
  if (/\b(hook|opening|shuru|start)\b/i.test(cmd)) return scenes[0]?.id || null;
  if (/\bproblem\b/i.test(cmd)) return scenes.find((s) => s.type === 'pain')?.id || null;
  return null;
}

const TONES = {
  emotional: (n) => `Think about it. ${n}`,
  fun: (n) => `${n} Simple, right? 😄`,
  serious: (n) => n.replace(/[!😄]/g, '.'),
  exciting: (n) => `${n.replace(/\.$/, '')}!`,
};

function edit({ command, selectedId, pitch: p }) {
  const cmd = String(command || '');
  const scenes = (p?.scenes || []).map((s) => ({ ...s }));
  const all = /\b(whole|sab|saare|poora|puri|everything|all)\b/i.test(cmd);
  const named = findScene(cmd, scenes);
  const pointsAtSelected = /\b(isko|isse|ise|this|it|idhu|ye|yeh)\b/i.test(cmd);
  const target = named || (pointsAtSelected || !all ? selectedId : null);
  const out = (o) => ({ targetIds: [], needsScene: false, confidence: 0.9, clarify: null, reply: '', pitch: null, ...o });
  const needScene = (action) => out({ action, needsScene: true, clarify: 'Which scene? Tap it or say the number.' });

  if (/\b(undo|go back|pehle wala|wapas|previous)\b/i.test(cmd)) return out({ action: 'undo' });
  if (/^\s*(play|chalao|chala do|start)\b/i.test(cmd)) return out({ action: 'play' });
  if (/\b(share|bhej|send|done)\b/i.test(cmd)) return out({ action: 'share' });

  if (/\b(delete|remove|hata|hatao|nikal)\b/i.test(cmd)) {
    if (!target) return needScene('delete');
    const left = scenes.filter((s) => s.id !== target);
    return out({ action: 'delete', targetIds: [target], reply: `Removed scene ${scenes.findIndex((s) => s.id === target) + 1}.`, pitch: { ...p, scenes: left } });
  }

  const secs = cmd.match(/(\d{2})\s*(?:sec|second)/i);
  if (secs && all) {
    return out({ action: 'shorten', targetIds: scenes.map((s) => s.id), reply: `Pitch is now ${secs[1]} seconds.`, pitch: { ...p, lengthSeconds: Number(secs[1]), scenes: scenes.map((s) => ({ ...s, narration: trimWords(s.narration, 14), seconds: 0 })) } });
  }

  if (/\b(short|shorter|chhot|chot|chota|chhota|kam karo|brief)\w*/i.test(cmd)) {
    const ids = target ? [target] : scenes.map((s) => s.id);
    scenes.forEach((s) => ids.includes(s.id) && (s.narration = trimWords(s.narration, Math.max(8, Math.ceil(words(s.narration).length / 2)))));
    return out({ action: 'shorten', targetIds: ids, reply: target ? `Shortened scene ${scenes.findIndex((s) => s.id === target) + 1}.` : 'Shortened every scene.', pitch: { ...p, scenes } });
  }

  if (/\b(picture|image|photo|drawing|visual|dikhao|show)\b/i.test(cmd)) {
    if (!target) return needScene('redraw');
    const s = scenes.find((x) => x.id === target);
    s.visual = tidy(cmd);
    s.emoji = /kitchen|cook|khana|food|tiffin/i.test(cmd) ? '👩‍🍳' : /student|college/i.test(cmd) ? '🧑‍🎓' : /shop|dukaan/i.test(cmd) ? '🏪' : /phone|app/i.test(cmd) ? '📱' : '🖼️';
    return out({ action: 'redraw', targetIds: [target], reply: `New picture for scene ${scenes.indexOf(s) + 1}.`, pitch: { ...p, scenes } });
  }

  if (/\b(hindi|telugu|tamil|marathi|english)\b/i.test(cmd)) {
    return out({ action: 'language', reply: 'Changing language needs the Gemini key.', confidence: 0.9 });
  }

  const tone = /emotional|dil/i.test(cmd) ? 'emotional' : /fun|funny|mazedaar/i.test(cmd) ? 'fun' : /serious|professional/i.test(cmd) ? 'serious' : /exciting|josh/i.test(cmd) ? 'exciting' : null;
  if (tone) {
    const ids = target ? [target] : scenes.map((s) => s.id);
    scenes.forEach((s) => ids.includes(s.id) && (s.narration = trimWords(TONES[tone](s.narration), 25)));
    const label = target ? `scene ${scenes.findIndex((s) => s.id === target) + 1}` : 'the whole pitch';
    return out({ action: 'rewrite', targetIds: ids, reply: `Made ${label} more ${tone}.`, pitch: { ...p, scenes } });
  }

  return out({ action: 'unknown', confidence: 0.3, clarify: "I'm not sure what to change. Try 'shorten scene 2' or 'make it funnier'." });
}

const question = (language, point) => {
  const mix = { hi: 'hinglish', mr: 'hinglish', ta: 'tanglish' }[language] || language;
  return (QUESTIONS[mix] || QUESTIONS.en)[point];
};

module.exports = { understand, pitch, edit, normalisePitch, detectLanguage, question };
