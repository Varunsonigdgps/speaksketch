# Fine-tuned Delhi Metro ticket parser (10 languages)

A small model that turns one spoken ticket request into structured JSON, so the app can book a Delhi Metro ticket by voice in **English, Hindi, Marathi, Bengali, Tamil, Telugu, Gujarati, Punjabi, Kannada and Malayalam**, written in the language's own script or in English letters.

```
state: from=none; to=none; count=1; lang=bn
said:  রাজীব চক থেকে হৌজ খাস দুটো টিকিট দিন
  →    {"intent":"book","from":"Rajiv Chowk","to":"Hauz Khas","count":2}

state: from=Rajiv Chowk; to=Hauz Khas; count=1; lang=ta
said:  evlo aagum
  →    {"intent":"fare","from":null,"to":null,"count":null}
```

- **Base model:** [Qwen/Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct) (Apache-2.0)
- **Method:** LoRA (r=16) on all attention and MLP layers, bf16, 2 epochs, on one RTX 4060 Laptop GPU (8 GB), 61 minutes
- **Intents:** `book`, `fare`, `confirm`, `cancel`, `swap`, `unknown`
- **Language hint:** the app passes the language picked in its dropdown (`lang=ta`), or `auto`
- **Output:** official station names in English, whatever language or script the user spoke

## Why fine-tune

A general model like Groq's gpt-oss-120b needs the whole station list in every prompt (about 2,500 tokens), runs into free-tier rate limits, and struggles with station names written in Indian scripts. The fine-tuned 1.5B model knows the 243 stations, their nicknames and their spellings in 8 scripts, uses a short prompt, runs on a laptop GPU with no API key, and gives the same answer every time. See [RESULTS.md](RESULTS.md).

## Files

| File | What it does |
|---|---|
| `languages.js` | Sentence patterns for the 10 languages, in each language's script and in English letters, plus number, yes, no and fare words |
| `generate-data.js` | Builds 10,000 training, 400 validation and 1,000 test examples (100 per language). Adds speech-recognition style mistakes to station names ("house khas", "kashmiri gate") and common spelling variants in Indian scripts (e.g. Bengali চক for "chowk"). The last two sentence patterns of each language are kept out of training and used only for testing. |
| `../server/metro/names-hi.json` | Hindi (Devanagari) name of every station |
| `../server/metro/scripts.js` | Converts the Hindi names to Bengali, Gurmukhi, Gujarati, Tamil, Telugu, Kannada and Malayalam scripts |
| `handwritten-test.json` | 50 hand-written English/Hinglish/Tanglish requests |
| `handwritten-multilingual.json` | 48 hand-written requests in 9 Indian languages, with natural spellings the converter doesn't produce |
| `adapter/` | **The trained LoRA adapter (36 MB, bf16).** Enough to run the model without training. |
| `train.py` | LoRA fine-tuning with checkpoints every 250 steps (resumes automatically if interrupted) |
| `evaluate.py` | Accuracy on all test sets, broken down by language and script |
| `serve.py` | Small HTTP server for the model (`POST /parse`). If no trained model is in the volume yet, it builds one from the base model + `adapter/` on first start. |
| `compare.js` | Runs a hand-written test set through the whole app (fine-tuned model vs Groq) |

## Use the trained model (NVIDIA GPU + Docker Desktop)

No training needed. From the repo root:

```bash
docker compose --profile gpu up
```

The first start downloads Qwen2.5-1.5B-Instruct (about 3 GB), applies `adapter/`, and saves the merged model in the `metro-models` Docker volume. After that it starts in seconds. Without a GPU, the app falls back to Groq (or simple rules).

## Train it yourself

From the repo root:

```bash
docker run --rm -v "$PWD:/w" -w /w node:20-alpine node training/generate-data.js
docker compose -f training/docker-compose.yml build
docker compose -f training/docker-compose.yml run --rm train
docker compose -f training/docker-compose.yml run --rm eval
```

On an 8 GB laptop GPU, training takes about an hour, using batch size 4 with gradient accumulation and gradient checkpointing. The full model (about 3 GB) stays in the `metro-models` Docker volume. To update the committed adapter, copy `/models/metro-parser-adapter` from the volume into `training/adapter/`.

## Limits

- Sentence patterns and test sentences were written by the team, not by native speakers of every language. Please have native speakers review `languages.js` and the reply texts in `public/metro-lang.js`.
- Station names in scripts other than Devanagari come from automatic conversion. They are readable, but they are not always the spelling a native writer would choose.
- Urdu, Odia and Assamese are not covered yet.
