// Optional Wispr Flow API transcription.
// The Wispr Flow developer API needs approval from the Wispr team. Without a key,
// voice input works through the Wispr Flow desktop/mobile app, which dictates straight
// into SpeakSketch's text boxes, or through the browser's own speech recognition.
// Docs: https://api-docs.wisprflow.ai
const KEY = process.env.WISPR_API_KEY || '';
const URL = process.env.WISPR_API_URL || 'https://platform-api.wisprflow.ai/api/v1/dash/api';

const enabled = () => Boolean(KEY);

// body: { audio: base64 16 kHz mono WAV, language: ["hi", "en"] }
async function transcribe(body) {
  if (!KEY) throw Object.assign(new Error('Wispr Flow API key not set'), { status: 501 });
  if (!body.audio) throw Object.assign(new Error('Missing audio'), { status: 400 });

  const res = await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
    body: JSON.stringify({
      audio: body.audio,
      language: Array.isArray(body.language) ? body.language : [],
      context: { app: { type: 'other' }, dictionary_context: body.dictionary || [] },
    }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw Object.assign(new Error(`Wispr Flow API ${res.status}: ${detail}`), { status: 502 });
  }
  const data = await res.json();
  return { text: data.text || '', language: data.detected_language || null };
}

module.exports = { enabled, transcribe };
