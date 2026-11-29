# Results: fine-tuned Delhi Metro ticket parser

Measured on 30 Nov 2026 on one NVIDIA RTX 4060 Laptop GPU (8 GB). This is version 2, trained on 10 languages. Version 1 (English, Hinglish and Tanglish only) is summarised at the end.

## Training (v2)

| | |
|---|---|
| Base model | Qwen2.5-1.5B-Instruct |
| Method | LoRA r=16, alpha 32, all attention + MLP layers; 18.5M trainable parameters (1.2% of the model) |
| Data | 10,000 generated examples in 10 languages (own script and English letters), 400 validation |
| Schedule | 2 epochs, 1,250 steps, batch 16 (4 × 4 accumulation), lr 2e-4 cosine, bf16, gradient checkpointing |
| Time | 61 minutes |
| Validation loss | 0.44 at the start → 0.0019 at the end |

## Accuracy

**Through the app.** Hand-written requests are sent to `/api/metro/parse`, the same path a user's words take, including the station-name check. "Right" means the app ends up doing the correct thing.

| Test set | Groq gpt-oss-120b (given the full station list) | **Fine-tuned Qwen2.5-1.5B (v2)** |
|---|---|---|
| 48 requests in 9 Indian languages | 93.8% · median 2.7 s | **95.8%** · median 0.67 s |
| 50 requests in English / Hinglish / Tanglish | 92% · median 0.68 s | **98%** · median 0.57 s |

Groq is slower on the Indian-language set mainly because of its free-tier rate limit: each request carries the station list, about 2,500 tokens. Judged by exact output (every field exactly as expected), Groq scores only 29% on the 9-language set, because it fills in fields nobody mentioned. The app tolerates that, which is why we report outcomes.

**The model on its own** (exact JSON, no station-name check):

| Test set | Before fine-tuning | v1 (3 languages) | **v2 (10 languages)** |
|---|---|---|---|
| 50 hand-written, English/Hinglish/Tanglish | 6% | 94% | **94%** |
| 48 hand-written, 9 Indian languages | – | – | **95.8%** |
| 1,000 held-out generated examples, 10 languages | – | – | **95.3%** |

**Held-out examples by language** (each language in its own script and in English letters; includes sentence patterns never seen in training):

| Language | Own script | English letters |
|---|---|---|
| English | – | 97% |
| Hindi | 97% | 96% |
| Marathi | 98% | 95% |
| Bengali | 93% | 95% |
| Tamil | 88% | 95% |
| Telugu | 100% | 98% |
| Gujarati | 98% | 100% |
| Punjabi | 100% | 82% |
| Kannada | 98% | 98% |
| Malayalam | 89% | 95% |

**Hand-written, by language:** Bengali 6/6, Gujarati 5/5, Hindi 3/3, Kannada 5/5, Marathi 6/6, Punjabi 5/5, Telugu 5/5, Tamil 4/5, Malayalam 4/5, Auto-detect 3/3.

## What still goes wrong

- **Punjabi in English letters (82%):** "di ticket de **do**" (give the ticket) is sometimes read as "2 tickets", because "do" also means two in Hindi and Punjabi.
- **Tamil and Malayalam scripts (88–89%):** names written very differently from our converted spellings ("சாகேத்" for Saket) are sometimes mapped to the wrong station. Malayalam's joined forms ("ചൗക്കിൽ") are harder.
- **Corrections in one sentence:** "nahi saket nahi, malviya nagar" was read as from Malviya Nagar to Saket.
- **Groq's real mistakes, for comparison:** "be ticket" (Gujarati, 2 tickets) became 1 ticket; "do ticket kar do" became *confirm*, which would book 1 ticket instead of 2; Bengali script was sometimes not understood at all.

## Why it matters for the product

- More accurate than a 120B general model on this task, and about 4× faster on Indian languages.
- No API key, no rate limit, and the prompt is short, because the model knows the 243 stations, their nicknames and their spellings in 8 scripts.
- Runs locally on a laptop GPU, so a kiosk or phone version could do this step without internet.
- Same answer every time for the same sentence.

## Caveats

- Sentence patterns, reply texts and test sentences were written by the team, not by native speakers of all 9 languages. Station names in scripts other than Devanagari are automatic conversions. A native-speaker review and recordings from real commuters are the next step.
- Station lists come from Wikipedia (fetched 29 Nov 2026). Most distances between stations are estimated, so **fares are estimates**; the fare slabs (₹11 to ₹64) were not confirmed against DMRC's website.
- After seeing v1's test results, we added a server rule for time phrases ("ek second ruko") and added such phrases to the training data. The v2 numbers above are from a model trained with that data, on test sets written beforehand.
- Booking is a demo. No payment is taken and the ticket is not valid for travel.

## Version 1 (for reference)

Trained on 6,000 English/Hinglish/Tanglish examples in 27 minutes. 94% exact on the 50 hand-written requests (6% before training), 96% through the app against Groq's 92%. It could not read Indian scripts other than a few Hindi sentences.
