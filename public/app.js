/* SpeakSketch front end.
   Voice input comes from three places, all feeding onUserText():
   1. Wispr Flow (desktop or mobile app) dictating straight into the text box: detected and auto-sent.
   2. The Wispr Flow API, when the server has WISPR_API_KEY (mic button records, server transcribes).
   3. The browser's own speech recognition (Chrome / Edge), as a free backup. */

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const state = {
  config: { ai: 'demo', wisprApi: false },
  stage: 'idea', // idea | followup | check | pitch | share | view
  ideaText: '',
  askedShort: false,
  understanding: null,
  asked: 0,
  skipped: [],
  answeringFor: null,
  lengthSeconds: 60,
  pitch: null,
  history: [],
  selectedId: null,
  pendingCommand: null,
  pitchId: null,
  lang: 'auto',
  muted: false,
  busy: false,
  holdMode: false,
  noiseChecked: false,
};

const YES = /^\s*(yes|yeah|yep|haan|haa|ha|han|sahi|correct|theek|thik|ok|okay|aamam|aama|avunu|ho|hoy|chalo|make it|bana do|banao|go ahead)\b/i;
const NO = /^\s*(no|nope|nahi|nahin|nai|illa|ledu|aisa nahi)\b/i;
const SKIP = /\b(skip|chhodo|chodo|pata nahi|later|baad mein|don'?t know|dont know|not sure|theriyala|teliyadu|mahit nahi)\b/i;
const SAMPLE = 'So basically mera idea hai ki ghar pe tiffin banane wali aunties ko office walon se connect karna, daily subscription type. Office walon ko roz ghar jaisa khana nahi milta aur bahar ka khana mehenga hai.';

/* ---------------- Speaking ---------------- */
function voiceLang(text) {
  if (/[ऀ-ॿ]/.test(text)) return state.lang === 'mr-IN' ? 'mr-IN' : 'hi-IN';
  if (/[஀-௿]/.test(text)) return 'ta-IN';
  if (/[ఀ-౿]/.test(text)) return 'te-IN';
  return 'en-IN';
}

function speak(text) {
  return new Promise((resolve) => {
    if (state.muted || !('speechSynthesis' in window) || !text) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voiceLang(text);
    const voice = speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === u.lang) ||
      speechSynthesis.getVoices().find((v) => v.lang.startsWith(u.lang.slice(0, 2)));
    if (voice) u.voice = voice;
    u.rate = 1.02;
    u.onend = u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}
const stopSpeaking = () => 'speechSynthesis' in window && speechSynthesis.cancel();

/* ---------------- UI helpers ---------------- */
function show(screen) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `screen-${screen}`));
  $('dock').hidden = screen === 'loading' || screen === 'share' || screen === 'view';
  window.scrollTo({ top: 0, behavior: 'smooth' });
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
  $('chat').appendChild(b);
  b.scrollIntoView({ behavior: 'smooth', block: 'end' });
  return b;
}

function appSays(text, { bubbleIt = true } = {}) {
  if (bubbleIt && (state.stage === 'idea' || state.stage === 'followup')) bubble('app', text);
  status(text);
  return speak(text);
}

function status(text, kind = '') {
  $('dockStatus').textContent = text || '';
  $('dockStatus').className = `dock-status ${kind}`;
}

function setDock(hint, placeholder) {
  $('dockHint').textContent = hint;
  $('voiceText').placeholder = placeholder;
}

let chipTimer;
function undoChip(text) {
  $('chipText').textContent = text;
  $('chip').hidden = false;
  clearTimeout(chipTimer);
  chipTimer = setTimeout(() => ($('chip').hidden = true), 5000);
}

function confirmBox(text) {
  return new Promise((resolve) => {
    $('confirmText').textContent = text;
    $('confirm').hidden = false;
    state.confirmResolve = (ok) => {
      $('confirm').hidden = true;
      state.confirmResolve = null;
      resolve(ok);
    };
    speak(text);
  });
}

async function api(path, body, method = body ? 'POST' : 'GET') {
  const res = await fetch(path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Retry once on network errors, as the prompt asks.
async function apiRetry(path, body) {
  try {
    return await api(path, body);
  } catch (err) {
    await sleep(800);
    return api(path, body);
  }
}

const wordCount = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

/* ---------------- Main flow: every input lands here ---------------- */
async function onUserText(raw, via = 'typed') {
  const text = String(raw || '').trim();
  if (!text) return;
  const clearBox = () => {
    $('voiceText').value = '';
    $('voiceText').classList.remove('unsure');
    autosize();
  };

  // A yes/no answer to an open confirm dialog (the app is busy waiting for it)
  if (state.confirmResolve) {
    clearBox();
    if (YES.test(text)) return state.confirmResolve(true);
    if (NO.test(text)) return state.confirmResolve(false);
    return speak('Please say yes or no.');
  }
  if (state.busy) return;
  stopSpeaking();
  clearBox();

  state.busy = true;
  try {
    if (state.stage === 'idea') await handleIdea(text, via);
    else if (state.stage === 'followup') await handleFollowUp(text, via);
    else if (state.stage === 'check') await handleCheck(text, via);
    else if (state.stage === 'pitch') await handleEdit(text, via);
  } catch (err) {
    console.error(err);
    status("Something went wrong. Try again in a moment.", 'warn');
    speak('Something went wrong. Please try again.');
  } finally {
    state.busy = false;
  }
}

const viaLabel = (via) => ({ wispr: 'via Wispr Flow', 'wispr-api': 'via Wispr Flow API', mic: 'via browser mic', typed: 'typed' }[via] || via);

// Steps 1-2: the idea
async function handleIdea(text, via) {
  bubble('user', text, viaLabel(via));
  state.ideaText = state.ideaText ? `${state.ideaText.replace(/[.!?\s]*$/, '')}. ${text}` : text;
  if (wordCount(state.ideaText) < 15 && !state.askedShort) {
    state.askedShort = true;
    return appSays('Nice start! What problem does it solve?');
  }
  await understand({ transcript: state.ideaText });
}

// Step 3: follow-up answers
async function handleFollowUp(text, via) {
  bubble('user', text, viaLabel(via));
  if (SKIP.test(text) && wordCount(text) <= 4) {
    state.skipped.push(state.answeringFor);
    return understand({ transcript: '', previous: state.understanding, answeringFor: null });
  }
  await understand({ transcript: text, previous: state.understanding, answeringFor: state.answeringFor });
}

async function understand(body) {
  const thinking = bubble('app', 'Listening closely…');
  thinking.classList.add('thinking');
  let result;
  try {
    result = await apiRetry('/api/understand', { ...body, skipped: state.skipped });
  } finally {
    thinking.remove();
  }
  const before = state.understanding?.points || {};
  state.understanding = result;
  const missing = (result.missing || []).filter((p) => !state.skipped.includes(p));

  if (missing.length && state.asked < 2 && result.followUp) {
    state.asked++;
    state.answeringFor = missing[0];
    state.stage = 'followup';
    setDock('Answer by voice, or say "skip".', 'Your answer…');
    return appSays(result.followUp);
  }
  goCheck(before);
}

// Step 4: check
function goCheck(before = {}) {
  state.stage = 'check';
  const u = state.understanding;
  $('titleInput').value = u.title || 'My idea';
  $('summaryText').textContent = u.summary || '';
  renderPoints(before);
  show('check');
  setDock('Say "sahi hai" / "correct", or say what to fix.', 'e.g. "Not offices, colleges also"');
  appSays(u.confirmLine || `So, ${u.summary} Right?`, { bubbleIt: false });
}

const POINT_LABELS = { who: 'Who', problem: 'Problem', fix: 'Our fix', money: 'Money' };
function renderPoints(before = {}) {
  const dl = $('pointsList');
  dl.innerHTML = '';
  for (const key of Object.keys(POINT_LABELS)) {
    const value = state.understanding.points?.[key];
    const wrap = document.createElement('div');
    wrap.className = 'point';
    if (before && Object.keys(before).length && before[key] !== value) wrap.classList.add('glow');
    const dt = document.createElement('dt');
    dt.textContent = POINT_LABELS[key];
    const dd = document.createElement('dd');
    dd.contentEditable = 'true';
    dd.textContent = value || 'Not mentioned';
    dd.classList.toggle('empty', !value);
    dd.addEventListener('focus', () => dd.classList.contains('empty') && ((dd.textContent = ''), dd.classList.remove('empty')));
    dd.addEventListener('blur', () => {
      const v = dd.textContent.trim();
      state.understanding.points[key] = v || null;
      dd.textContent = v || 'Not mentioned';
      dd.classList.toggle('empty', !v);
    });
    wrap.append(dt, dd);
    dl.appendChild(wrap);
    if (wrap.classList.contains('glow')) setTimeout(() => wrap.classList.remove('glow'), 1600);
  }
}

async function handleCheck(text) {
  if (YES.test(text)) return makePitch();
  // A correction: "No, all colleges, not just offices" / "Not offices, colleges also"
  const correction = text.replace(NO, '').replace(/^[\s,.-]+/, '');
  if (!correction) return appSays('What should it say instead?', { bubbleIt: false });
  status('Updating…');
  const before = { ...state.understanding.points };
  state.understanding = await apiRetry('/api/understand', {
    transcript: correction,
    previous: state.understanding,
    correction: true,
    skipped: state.skipped,
  });
  state.understanding.title = $('titleInput').value || state.understanding.title;
  $('summaryText').textContent = state.understanding.summary || '';
  renderPoints(before);
  appSays('Updated. Shall I make the pitch now?', { bubbleIt: false });
}

// Step 5: build the pitch
async function makePitch() {
  stopSpeaking();
  const u = state.understanding;
  u.title = $('titleInput').value.trim() || u.title;
  show('loading');
  const total = state.lengthSeconds === 30 ? 5 : 6;
  let n = 1;
  const tick = () => {
    $('loadingText').textContent = `Sketching scene ${n} of ${total}…`;
    $('loadingBar').style.width = `${(n / total) * 90}%`;
  };
  tick();
  const timer = setInterval(() => n < total && (n++, tick()), 1400);
  try {
    const pitch = await apiRetry('/api/pitch', {
      title: u.title,
      summary: u.summary,
      points: u.points,
      lengthSeconds: state.lengthSeconds,
      language: 'en',
    });
    state.pitch = pitch;
    state.history = [];
    state.stage = 'pitch';
    $('loadingBar').style.width = '100%';
    await sleep(250);
    renderPitch();
    show('pitch');
    setDock('Tap a scene and say what to change, or say it for the whole pitch.', 'e.g. "Isko thoda emotional banao"');
    savePitch();
    await appSays('Your pitch is ready. Say play, or tell me what to change.', { bubbleIt: false });
  } catch (err) {
    show('check');
    status("Couldn't build the pitch. Check your internet and try again.", 'warn');
  } finally {
    clearInterval(timer);
  }
}

function sceneEl(s, i, readonly) {
  const li = document.createElement('li');
  li.className = 'scene';
  li.dataset.id = s.id;
  if (!readonly && s.id === state.selectedId) li.classList.add('selected');
  li.innerHTML = `
    <div class="thumb" style="background:${s.color}" aria-hidden="true"></div>
    <div class="scene-body">
      <div class="scene-top"><span class="scene-num"></span><span class="scene-type"></span><span class="scene-secs"></span></div>
      <div class="scene-caption"></div>
      <p class="scene-narr"></p>
      <div class="scene-visual"></div>
    </div>`;
  li.querySelector('.thumb').textContent = s.emoji;
  li.querySelector('.scene-num').textContent = i + 1;
  li.querySelector('.scene-type').textContent = s.type;
  li.querySelector('.scene-secs').textContent = `· ${s.seconds}s`;
  li.querySelector('.scene-caption').textContent = s.onScreen;
  li.querySelector('.scene-narr').textContent = s.narration;
  li.querySelector('.scene-visual').textContent = s.visual ? `🎨 ${s.visual}` : '';
  li.setAttribute('aria-label', `Scene ${i + 1}: ${s.onScreen}`);
  if (!readonly) {
    li.tabIndex = 0;
    li.addEventListener('click', () => selectScene(s.id));
    li.addEventListener('keydown', (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), selectScene(s.id)));
  }
  return li;
}

function renderPitch(flashIds = []) {
  const p = state.pitch;
  $('pitchTitle').textContent = p.title;
  const secs = p.scenes.reduce((a, s) => a + s.seconds, 0);
  $('pitchMeta').textContent = `${p.scenes.length} scenes · ${secs} seconds${state.selectedId ? ` · scene ${sceneIndex(state.selectedId) + 1} selected` : ''}`;
  $('fallbackNote').hidden = p.source !== 'fallback';
  $('fallbackNote').textContent = 'The AI was busy, so this is a simple version. You can still edit it, or try again later.';
  const ol = $('scenes');
  ol.innerHTML = '';
  p.scenes.forEach((s, i) => ol.appendChild(sceneEl(s, i, false)));
  flashIds.forEach((id) => {
    const el = ol.querySelector(`[data-id="${id}"]`);
    if (el) {
      el.classList.add('flash');
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
}

const sceneIndex = (id) => state.pitch.scenes.findIndex((s) => s.id === id);

function selectScene(id) {
  state.selectedId = state.selectedId === id ? null : id;
  renderPitch();
  if (state.pendingCommand && state.selectedId) {
    const cmd = state.pendingCommand;
    state.pendingCommand = null;
    document.querySelectorAll('.scene.candidate').forEach((el) => el.classList.remove('candidate'));
    onUserText(cmd, 'typed');
  } else if (state.selectedId) {
    status(`Scene ${sceneIndex(id) + 1} selected. Say what to change.`);
  }
}

// Step 6: fix by talking
async function handleEdit(text) {
  // Answering "Which scene?" with a number
  if (state.pendingCommand) {
    const n = text.match(/\d/) || text.match(/\b(one|two|three|four|five|six|seven)\b/i);
    const map = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };
    const idx = n ? Number(map[n[0].toLowerCase()] || n[0]) : NaN;
    if (state.pitch.scenes[idx - 1]) {
      state.selectedId = state.pitch.scenes[idx - 1].id;
      text = state.pendingCommand;
    }
    state.pendingCommand = null;
    document.querySelectorAll('.scene.candidate').forEach((el) => el.classList.remove('candidate'));
  }

  status(`Working on: “${text}”`);
  const result = await apiRetry('/api/edit', { command: text, selectedId: state.selectedId, pitch: state.pitch });

  if (result.action === 'undo') return undo();
  if (result.action === 'play') return play(state.pitch);
  if (result.action === 'share') return goShare();

  if (result.needsScene || ((result.confidence ?? 1) < 0.7 && !result.pitch) || (!result.pitch && result.clarify)) {
    state.pendingCommand = text;
    const ids = result.targetIds?.length ? result.targetIds : state.pitch.scenes.map((s) => s.id);
    ids.forEach((id) => document.querySelector(`.scene[data-id="${id}"]`)?.classList.add('candidate'));
    return appSays(result.clarify || 'Which scene? Tap it or say the number.', { bubbleIt: false });
  }

  if (!result.pitch) return appSays(result.reply || "I'm not sure what to change. Try 'shorten scene 2'.", { bubbleIt: false });

  if (result.action === 'delete') {
    const n = sceneIndex(result.targetIds?.[0]) + 1;
    const ok = await confirmBox(n > 0 ? `Delete scene ${n}?` : 'Delete that scene?');
    if (!ok) return appSays('Okay, kept it.', { bubbleIt: false });
  }

  state.history.push(JSON.parse(JSON.stringify(state.pitch)));
  state.history = state.history.slice(-20);
  state.pitch = result.pitch;
  if (state.selectedId && sceneIndex(state.selectedId) < 0) state.selectedId = null;
  renderPitch(result.targetIds || []);
  const reply = result.reply || 'Done.';
  undoChip(reply);
  savePitch();
  appSays(reply, { bubbleIt: false });
}

function undo() {
  $('chip').hidden = true;
  const prev = state.history.pop();
  if (!prev) return appSays('Nothing to undo yet.', { bubbleIt: false });
  state.pitch = prev;
  if (state.selectedId && sceneIndex(state.selectedId) < 0) state.selectedId = null;
  renderPitch();
  savePitch();
  appSays('Back to the previous version.', { bubbleIt: false });
}

// Save every version so the share link always shows the latest one
let saveChain = Promise.resolve();
function savePitch() {
  const snapshot = JSON.parse(JSON.stringify(state.pitch));
  saveChain = saveChain
    .then(async () => {
      if (state.pitchId) await api(`/api/pitches/${state.pitchId}`, { pitch: snapshot }, 'PUT');
      else state.pitchId = (await api('/api/pitches', { pitch: snapshot })).id;
    })
    .catch((err) => console.warn('Save failed', err));
  return saveChain;
}

// Step 7: share
async function goShare() {
  stopSpeaking();
  await savePitch();
  if (!state.pitchId) return appSays("Couldn't save the pitch. Try again.", { bubbleIt: false });
  state.stage = 'share';
  const link = `${location.origin}/p/${state.pitchId}`;
  $('shareLink').value = link;
  $('waBtn').href = `https://wa.me/?text=${encodeURIComponent(`Check out my pitch for ${state.pitch.title}: ${link}`)}`;
  show('share');
  speak('Your link is ready.');
}

/* ---------------- Player ---------------- */
let playing = null;
async function play(pitch) {
  stopSpeaking();
  const token = {};
  playing = token;
  $('player').hidden = false;
  const dots = $('playerDots');
  dots.innerHTML = pitch.scenes.map(() => '<span></span>').join('');
  for (let i = 0; i < pitch.scenes.length; i++) {
    if (playing !== token) return;
    const s = pitch.scenes[i];
    $('playerEmoji').textContent = s.emoji;
    $('playerEmoji').style.animation = 'none';
    void $('playerEmoji').offsetWidth;
    $('playerEmoji').style.animation = '';
    $('playerCaption').textContent = s.onScreen;
    $('playerSub').textContent = s.narration;
    document.querySelector('.player-stage').style.background = s.color;
    [...dots.children].forEach((d, j) => d.classList.toggle('on', j === i));
    const started = Date.now();
    await speak(s.narration);
    const rest = s.seconds * 1000 - (Date.now() - started);
    if (state.muted || !('speechSynthesis' in window)) await sleep(Math.max(rest, 1500));
    else await sleep(Math.min(Math.max(rest, 300), 1200));
  }
  if (playing === token) closePlayer();
}
function closePlayer() {
  playing = null;
  stopSpeaking();
  $('player').hidden = true;
}

/* ---------------- Voice input ---------------- */
const textBox = $('voiceText');
function autosize() {
  textBox.style.height = 'auto';
  textBox.style.height = `${Math.min(textBox.scrollHeight, 120)}px`;
  textBox.style.overflowY = textBox.scrollHeight > 120 ? 'auto' : 'hidden';
}

// 1. Wispr Flow dictation: it inserts a whole phrase at once (usually as a paste).
let wisprTimer;
let lastLen = 0;
textBox.addEventListener('focus', stopSpeaking);
textBox.addEventListener('input', (e) => {
  autosize();
  textBox.classList.remove('unsure');
  const jump = textBox.value.length - lastLen;
  lastLen = textBox.value.length;
  const dictated = e.inputType === 'insertFromPaste' || e.inputType === 'insertReplacementText' || (e.data && e.data.length > 12) || jump > 12;
  clearTimeout(wisprTimer);
  if (dictated && !listening) {
    status('Got your words from Wispr Flow. Sending…', 'ok');
    wisprTimer = setTimeout(() => onUserText(textBox.value, 'wispr'), 1300);
  }
});
textBox.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    clearTimeout(wisprTimer);
    onUserText(textBox.value, 'typed');
  } else if (e.key.length === 1) {
    clearTimeout(wisprTimer); // user is typing by hand, wait for Enter
  }
});
$('sendBtn').addEventListener('click', () => {
  clearTimeout(wisprTimer);
  onUserText(textBox.value, textBox.dataset.via || 'typed');
  textBox.dataset.via = '';
});

function micBlocked() {
  stopListening();
  status('Mic is blocked. Type here or dictate with Wispr Flow. To allow the mic, click the lock icon in the address bar.', 'warn');
  textBox.focus();
}

// Check background noise once; if it is loud, switch to hold-to-talk.
async function checkNoise() {
  if (state.noiseChecked || !navigator.mediaDevices?.getUserMedia) return;
  state.noiseChecked = true;
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    ctx.createMediaStreamSource(stream).connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    let sum = 0;
    let frames = 0;
    const end = Date.now() + 600;
    while (Date.now() < end) {
      analyser.getFloatTimeDomainData(buf);
      sum += Math.sqrt(buf.reduce((a, v) => a + v * v, 0) / buf.length);
      frames++;
      await sleep(50);
    }
    ctx.close();
    if (sum / frames > 0.06) {
      state.holdMode = true;
      $('micBtn').classList.add('hold');
      status("It's loud here. Hold the mic button while you speak.", 'warn');
      speak('It is loud here. Hold the button while you speak.');
      return 'loud';
    }
  } catch (err) {
    if (err.name === 'NotAllowedError') {
      micBlocked();
      return 'blocked';
    }
  } finally {
    stream?.getTracks().forEach((t) => t.stop());
  }
}

let listening = false;
let rec = null;
let mediaRec = null;

async function startListening() {
  stopSpeaking();
  closePlayer();
  const noise = await checkNoise();
  if (noise === 'blocked' || noise === 'loud') return; // in loud mode, the user now holds the button
  if (state.config.wisprApi) return startWisprApi();
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    status('This browser has no built-in speech. Click the box and dictate with Wispr Flow.', 'warn');
    return textBox.focus();
  }
  startBrowserSpeech(SR);
}

function stopListening() {
  listening = false;
  $('micBtn').classList.remove('listening');
  $('micBtn').setAttribute('aria-label', 'Start speaking');
  try { rec?.stop(); } catch {}
  try { mediaRec?.state === 'recording' && mediaRec.stop(); } catch {}
}

// 3. Browser speech recognition (Chrome / Edge)
function startBrowserSpeech(SR) {
  rec = new SR();
  rec.lang = state.lang === 'auto' ? 'en-IN' : state.lang;
  rec.continuous = true;
  rec.interimResults = true;
  let finalText = '';
  let confidences = [];
  let heardAnything = false;
  let silenceTimer;
  const startTimer = setTimeout(() => {
    if (!heardAnything) {
      stopListening();
      status('Take your time. Tap the mic when ready.');
    }
  }, 7000);
  const maxTimer = setTimeout(() => {
    if (listening) {
      status("That's the limit. Let's work with this.");
      stopListening();
    }
  }, 120000);

  rec.onresult = (e) => {
    heardAnything = true;
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) {
        finalText += `${r[0].transcript} `;
        if (r[0].confidence > 0) confidences.push(r[0].confidence);
      } else interim += r[0].transcript;
    }
    textBox.value = (finalText + interim).trim();
    autosize();
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(stopListening, state.holdMode ? 60000 : 5000);
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') micBlocked();
    else if (e.error === 'network') status('Speech service needs internet. Try Wispr Flow or type.', 'warn');
  };
  rec.onend = () => {
    clearTimeout(startTimer);
    clearTimeout(maxTimer);
    clearTimeout(silenceTimer);
    listening = false;
    $('micBtn').classList.remove('listening');
    const text = finalText.trim() || textBox.value.trim();
    if (!text) return;
    const avg = confidences.length ? confidences.reduce((a, b) => a + b, 0) / confidences.length : 1;
    if (avg < 0.6) {
      textBox.value = text;
      textBox.classList.add('unsure');
      textBox.dataset.via = 'mic';
      status('It was noisy. Check the words, tap ➤ to send, or tap the mic to say it again.', 'warn');
      return speak('It was noisy, say that once more?');
    }
    onUserText(text, 'mic');
  };

  listening = true;
  $('micBtn').classList.add('listening');
  $('micBtn').setAttribute('aria-label', 'Stop');
  textBox.value = '';
  status(state.holdMode ? 'Listening… release when done.' : 'Listening… tap again to stop.');
  rec.start();
}

// 2. Wispr Flow API: record, convert to 16 kHz mono WAV, send to our server
async function startWisprApi() {
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return micBlocked();
  }
  const chunks = [];
  mediaRec = new MediaRecorder(stream);
  mediaRec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const maxTimer = setTimeout(() => listening && stopListening(), 120000);
  mediaRec.onstop = async () => {
    clearTimeout(maxTimer);
    stream.getTracks().forEach((t) => t.stop());
    status('Transcribing with Wispr Flow…');
    try {
      const wav = await toWav16k(new Blob(chunks));
      const langs = state.lang === 'auto' ? [] : [state.lang.slice(0, 2)];
      const { text } = await api('/api/transcribe', { audio: wav, language: langs });
      if (!text || wordCount(text) < 1) return status("I didn't catch that. Tap the mic to try again.", 'warn');
      onUserText(text, 'wispr-api');
    } catch (err) {
      status('Wispr Flow API failed. Try the browser mic or type.', 'warn');
    }
  };
  listening = true;
  $('micBtn').classList.add('listening');
  status(state.holdMode ? 'Recording… release when done.' : 'Recording… tap again to stop.');
  mediaRec.start();
}

async function toWav16k(blob) {
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  ctx.close();
  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const pcm = (await offline.startRendering()).getChannelData(0);
  const buffer = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buffer);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, pcm.length * 2, true);
  pcm.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 0x7fff, true));
  let bin = '';
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// Mic button: tap to start/stop, or hold-to-talk in noisy places
const mic = $('micBtn');
mic.addEventListener('click', () => {
  if (state.holdMode) return;
  listening ? stopListening() : startListening();
});
mic.addEventListener('pointerdown', (e) => {
  if (!state.holdMode) return;
  e.preventDefault();
  if (!listening) {
    if (state.config.wisprApi) startWisprApi();
    else {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      SR ? startBrowserSpeech(SR) : textBox.focus();
    }
  }
});
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) =>
  mic.addEventListener(ev, () => state.holdMode && listening && stopListening())
);

/* ---------------- Buttons ---------------- */
document.querySelectorAll('.chip').forEach((c) =>
  c.addEventListener('click', () => {
    document.querySelectorAll('.chip').forEach((x) => {
      x.classList.toggle('active', x === c);
      x.setAttribute('aria-checked', String(x === c));
    });
    state.lang = c.dataset.lang;
  })
);
document.querySelectorAll('.seg').forEach((b) =>
  b.addEventListener('click', () => {
    document.querySelectorAll('.seg').forEach((x) => {
      x.classList.toggle('active', x === b);
      x.setAttribute('aria-checked', String(x === b));
    });
    state.lengthSeconds = Number(b.dataset.len);
  })
);
$('sampleBtn').addEventListener('click', () => onUserText(SAMPLE, 'typed'));
$('makeBtn').addEventListener('click', makePitch);
$('fixBtn').addEventListener('click', () => {
  setDock('Say what is wrong, e.g. "Not offices, colleges also". Or tap a line to edit it.', 'What should change?');
  textBox.focus();
});
$('playBtn').addEventListener('click', () => play(state.pitch));
$('shareBtn').addEventListener('click', goShare);
$('restartBtn').addEventListener('click', () => location.assign('/'));
$('backToPitch').addEventListener('click', () => {
  state.stage = 'pitch';
  show('pitch');
});
$('copyBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('shareLink').value);
  } catch {
    $('shareLink').select();
    document.execCommand('copy');
  }
  $('copyBtn').textContent = 'Copied ✓';
  setTimeout(() => ($('copyBtn').textContent = 'Copy link'), 1800);
});
$('printBtn').addEventListener('click', () => window.print());
$('chipUndo').addEventListener('click', undo);
$('confirmYes').addEventListener('click', () => state.confirmResolve?.(true));
$('confirmNo').addEventListener('click', () => state.confirmResolve?.(false));
$('playerClose').addEventListener('click', closePlayer);
$('muteBtn').addEventListener('click', () => {
  state.muted = !state.muted;
  $('muteBtn').textContent = state.muted ? '🔇' : '🔊';
  $('muteBtn').setAttribute('aria-pressed', String(state.muted));
  if (state.muted) stopSpeaking();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closePlayer();
});

/* ---------------- Start ---------------- */
async function init() {
  if ('speechSynthesis' in window) speechSynthesis.getVoices(); // warm up voice list
  try {
    state.config = await api('/api/config');
  } catch {}
  const badge = $('modeBadge');
  const names = { gemini: 'Gemini', groq: 'Groq' };
  const isDemo = !state.config.ai || state.config.ai === 'demo';
  badge.textContent = isDemo ? 'Demo mode' : `AI: ${state.config.ai.split('+').map((n) => names[n] || n).join(' / ')}`;
  badge.classList.toggle('demo', isDemo);
  badge.title = isDemo ? 'No AI key set, so simple built-in rules are used.' : `Models: ${state.config.model}`;

  const shared = location.pathname.match(/^\/p\/([a-z0-9]+)/);
  if (shared) {
    state.stage = 'view';
    try {
      const { pitch } = await api(`/api/pitches/${shared[1]}`);
      $('viewTitle').textContent = pitch.title;
      document.title = `${pitch.title} · SpeakSketch`;
      const ol = $('viewScenes');
      pitch.scenes.forEach((s, i) => ol.appendChild(sceneEl(s, i, true)));
      $('viewPlay').addEventListener('click', () => play(pitch));
    } catch {
      $('viewTitle').textContent = 'This pitch link does not exist.';
      $('viewPlay').hidden = true;
    }
    return show('view');
  }

  show('talk');
  setDock('Tap the mic, or click the box and dictate with Wispr Flow.', 'Speak or type your idea…');
  bubble('app', 'Go ahead, tell me your idea. Any language works.');
}
init();
