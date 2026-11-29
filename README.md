# SpeakSketch

**Say your idea. See it come alive.**

SpeakSketch turns a spoken idea into a short, narrated pitch you can watch, fix by talking, and share as a link. You talk about your idea for a minute in Hinglish, Tanglish, Hindi, Tamil, Telugu, Marathi or English. The app asks at most two follow-up questions, reads back what it understood, and builds a 30- or 60-second storyboard. Then you keep changing it out loud: "isko thoda emotional banao", "last scene hata do", "pehle wala better tha".

We built it for people with good ideas who can't easily show them: students from Tier-2 and Tier-3 colleges, home bakers, tuition teachers and shop owners, most of them on phones and not confident typists.

---

## Run it

You only need [Docker](https://www.docker.com/products/docker-desktop/).

```bash
docker compose up
```

Open **http://localhost:3000**. That's it.

With no keys set, the app runs in **demo mode**, where simple built-in rules stand in for the AI, so the full flow still works. For real AI understanding and writing, add a free Groq or Gemini key:

```bash
cp .env.example .env
# then put your key in .env: GROQ_API_KEY=... and/or GEMINI_API_KEY=...
docker compose up --build
```

Put keys in `.env`, never in `.env.example`: `.env` is git-ignored, the example file is public.

## Environment variables and API keys

All are optional. Put them in a `.env` file next to `docker-compose.yml` (see `.env.example`).

| Variable | Needed for | Where to get it | If missing |
|---|---|---|---|
| `GROQ_API_KEY` | Understanding the idea, writing scenes, applying voice edits | Free at [console.groq.com/keys](https://console.groq.com/keys) | Uses Gemini if set, else demo mode |
| `GROQ_MODEL` | Picking the Groq model | Default `openai/gpt-oss-120b` | Uses the default |
| `GROQ_BACKUP_MODEL` | Backup Groq model when the main one hits the free-tier rate limit | Default `openai/gpt-oss-20b` | Uses the default |
| `GEMINI_API_KEY` | Same job as Groq; tried first when both are set | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) (free tier not available on every Google project) | Uses Groq if set, else demo mode |
| `GEMINI_MODEL` | Picking the Gemini model | Default `gemini-flash-latest` | Uses the default |
| `WISPR_API_KEY` | Sending recorded audio to the Wispr Flow API | [platform.wisprflow.ai](https://platform.wisprflow.ai) (needs approval from Wispr) | Voice comes from the Wispr Flow app or the browser mic |
| `METRO_MODEL_URL` | Address of the fine-tuned metro ticket model | Default `http://metro-model:8000` (started by `docker compose --profile gpu up`) | Metro page uses Groq, then simple rules |

Keys stay on the server and are never sent to the browser.

## How voice input works (Wispr Flow)

Every voice step goes through one voice box at the bottom of the screen, and it accepts speech three ways:

1. **Wispr Flow app (main path).** Click the box and dictate with your Wispr Flow shortcut. Wispr Flow drops the whole phrase in at once; SpeakSketch notices that, marks it "via Wispr Flow" and sends it automatically. Wispr Flow handles accents, filler words and Hinglish far better than typing on a phone keyboard. This works on desktop and on phones with the Wispr Flow keyboard.
2. **Wispr Flow API.** If `WISPR_API_KEY` is set, the mic button records audio in the browser, converts it to 16 kHz mono WAV and the server sends it to the Wispr Flow transcription API.
3. **Browser mic (backup).** Without a Wispr key, the mic button uses the browser's built-in speech recognition (Chrome or Edge), set by the language chip (Auto, English, Hindi, Tamil, Telugu, Marathi).

Typing always works too. Spoken replies use the browser's text-to-speech with Indian voices where available, and the 🔊 button mutes them.

We also built this project with Wispr Flow: we dictated the requirements and the prompts for our AI coding tool, and wrote this README out loud.

## The voice flow

| Step | You say | SpeakSketch does |
|---|---|---|
| 1. Talk | "So basically mera idea hai ki ghar pe tiffin banane wali aunties ko office walon se connect karna…" | Listens; stops after 5 s of quiet or 2 minutes |
| 2. Fill the gaps | (answers) or "chhodo" | Asks about the missing points (who, problem, fix, money) one at a time in your language mix, at most twice: "Aur paisa kaise aayega? Commission ya monthly fee?" |
| 3. Check | "sahi hai" / "Not offices, colleges also" | Reads back a summary; a correction changes only that point and it glows |
| 4. Pitch | (pick 30 or 60 s) | Shows "Sketching scene 2 of 6…", then 5–6 scenes: hook, pain, fix, demo, money, ask. Says "Your pitch is ready. Say play, or tell me what to change." |
| 5. Fix by talking | "isko thoda emotional banao" (after tapping a scene), "scene 3 mein ek student dikhao", "last scene hata do", "make the whole thing 30 seconds", "Telugu lo cheppu", "pehle wala better tha" | Applies one action, flashes the scene, says what changed, shows Undo for 5 s |
| 6. Play | "play" | Full-screen narrated slideshow |
| 7. Share | "bhej do" / "done" | Saves the pitch and gives a link, WhatsApp button and Save as PDF |

## When things go wrong

| Situation | What happens |
|---|---|
| Loud background | A quick noise check before the first recording; if it's loud, the mic switches to hold-to-talk |
| Low recognition confidence (< 0.6) | The app doesn't guess. It keeps the words in the box, highlights it, and says "It was noisy, say that once more?" |
| Mic blocked | Shows how to allow it and moves focus to the text box for typing or Wispr Flow |
| Idea under 15 words | Asks "What problem does it solve?" |
| Mixed languages | Hinglish/Tanglish are accepted as-is; follow-ups come back in the same mix; the pitch is kept in English |
| "Delete it" with nothing tapped, or an unclear request | Highlights the possible scenes and asks "Which scene?"; tap one or say its number |
| Delete | Always asks "Delete scene 6?" first (answer by voice or button) |
| Talking while the app speaks | The app stops speaking at once |
| AI error or timeout (30 s) | Retries once if the error is temporary, tries the next AI provider (Gemini, then Groq), then falls back to a simple version so the demo never breaks |
| Silence after tapping the mic | Stops quietly after 7 s: "Take your time" |

## Metro ticket by voice (fine-tuned model)

Open **http://localhost:3000/metro** to book a Delhi Metro ticket by talking:

> "Bhaiya Rajiv Chowk se house khas ka do ticket" → *Rajiv Chowk se Hauz Khas, 2 ticket, ₹64. Book kar doon?* → "haan" → demo QR ticket
>
> "রাজীব চক থেকে হৌজ খাস দুটো টিকিট দিন" → *রাজীব চৌক থেকে হৌজ খাস, 2টা টিকিট, ₹64। বুক করব?*

- **10 languages:** English, Hindi, Marathi, Bengali, Tamil, Telugu, Gujarati, Punjabi, Kannada and Malayalam, written in the language's own script **or** in English letters (as Wispr Flow or a phone keyboard often types them). Pick your language from the **dropdown**, or leave it on Auto.
- **Replies** come back in the same writing you used, or always in the language's script, or always in English letters (the "Reply in" menu). Station names are shown in your script too, and the browser mic listens in the chosen language.
- Understands misheard station names ("house khas", "kashmiri gate"), old names ("HUDA City Centre", "Race Course") and follow-ups like "do ticket kar do", "moonu ticket", "ulta kar do", "kitna lagega", "rehne do", "venaam".
- Finds the route over all open lines (243 stations, with interchanges) and shows an **estimated** fare from distance slabs.
- Always asks before booking. **No payment is taken and the ticket is a demo, not valid for travel.**
- The words are understood by a **Qwen2.5-1.5B model we fine-tuned with LoRA** on a laptop RTX 4060; the trained adapter (36 MB) is in `training/adapter/` (see [training/README.md](training/README.md) and [training/RESULTS.md](training/RESULTS.md)). It gets **95.8% of hand-written requests in 9 Indian languages fully right** and runs locally with no API key. Without a GPU, the page falls back to Groq with the full station list, then to simple rules.

To use the fine-tuned model (NVIDIA GPU; no training needed, the first start builds it from the adapter):

```bash
docker compose --profile gpu up
```

## How it's built

```
Browser (public/)                         Server (server/, Node 20, no dependencies)
 ├─ voice box: Wispr Flow / mic / typing   ├─ POST /api/understand  idea + answers -> four points
 ├─ check card, scene cards, player        ├─ POST /api/pitch       points -> scenes (JSON)
 └─ undo history, confirm, share           ├─ POST /api/edit        voice command -> one action + new pitch
                                           ├─ POST /api/transcribe  audio -> Wispr Flow API (optional)
                                           ├─ /api/pitches          saves every version (Docker volume)
                                           └─ Gemini / Groq (or demo rules if no key)
```

- `server/server.js`: HTTP server, static files, pitch storage
- `server/ai.js`: AI prompts with JSON output; Gemini and Groq providers, retry and fallback
- `server/demo.js`: built-in rules for demo mode, plus checks that keep any pitch safe to render
- `server/wispr.js`: Wispr Flow API client
- `public/app.js`: the voice flow, voice input, player and sharing
- `server/metro/`: Delhi Metro network data, station matching, routes and fares (`metro.js`) and the ticket parser with its fallback chain (`parser.js`)
- `public/metro.html`, `public/metro.js`, `public/metro-lang.js`: the voice ticket page and its replies in 10 languages
- `server/metro/names-hi.json`, `server/metro/scripts.js`: station names in Hindi and their conversion to 7 other Indian scripts
- `training/`: dataset generator, LoRA fine-tuning, evaluation and the model server

Pitches are saved as JSON files in the `pitches` Docker volume, so share links survive restarts.

## Recording the demo video

1. Install the Wispr Flow app and sign in.
2. Run `docker compose up` (with a Groq or Gemini key for the best results) and open http://localhost:3000.
3. Click the voice box and dictate the idea with Wispr Flow in Hinglish, answer one follow-up, and say "sahi hai".
4. Tap a scene and say "isko thoda emotional banao", then "last scene hata do" (say "haan" to confirm), then "pehle wala better tha".
5. Say "play", then "bhej do", and open the link.
6. Open http://localhost:3000/metro (run `docker compose --profile gpu up` for the fine-tuned model). Pick a language from the dropdown, say "Rajiv Chowk se Hauz Khas do ticket" (or the same in Tamil, Bengali, etc.), ask "kitna lagega", then say "haan" to get the demo ticket.

## Idea deck

The investment deck is in [`deck/SpeakSketch-deck.pdf`](deck/SpeakSketch-deck.pdf) (source: `deck/index.html`). It covers the problem, solution, market, downstream dependencies and go-to-market plan.

## Known limits

- Scene pictures are emoji cards with a written description of the illustration; generating real images is the next step.
- "Video" means the narrated slideshow; to get a file, screen-record it. MP4 export is on the roadmap.
- Browser speech recognition is free but only works in Chrome and Edge and needs internet. Wispr Flow covers other browsers.
- Demo mode understands only simple patterns and can't translate; use a Groq or Gemini key for real use.
