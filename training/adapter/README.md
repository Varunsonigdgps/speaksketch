# metro-parser LoRA adapter (10 languages)

LoRA weights that turn [Qwen/Qwen2.5-1.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct) into the Delhi Metro voice ticket parser used by SpeakSketch's `/metro` page.

- **Languages:** English, Hindi, Marathi, Bengali, Tamil, Telugu, Gujarati, Punjabi, Kannada, Malayalam. Each can be written in its own script or in English letters.
- **Input:** booking state, language hint (`lang=ta` or `auto`), and what the user said. Use the system prompt in `../data/system-prompt.txt`.
- **Output:** `{"intent":"book|fare|confirm|cancel|swap|unknown","from":...,"to":...,"count":...}` with official Delhi Metro station names in English.
- **Training:** LoRA r=16, alpha 32, all attention and MLP projections, 2 epochs on 10,000 generated examples, 61 minutes on an RTX 4060 Laptop GPU. Stored in bf16 (36 MB).
- **Results:** 95.8% fully correct on 48 hand-written requests in 9 Indian languages; 95.3% on 1,000 held-out examples. See [../RESULTS.md](../RESULTS.md).

## Use

The easiest way is `docker compose --profile gpu up` from the repo root. The model server downloads the base model (about 3 GB, once), applies this adapter, and saves the merged model in the `metro-models` Docker volume.

In Python:

```python
from transformers import AutoModelForCausalLM, AutoTokenizer
from peft import PeftModel

base = AutoModelForCausalLM.from_pretrained("Qwen/Qwen2.5-1.5B-Instruct", torch_dtype="bfloat16")
model = PeftModel.from_pretrained(base, "training/adapter").merge_and_unload()
tok = AutoTokenizer.from_pretrained("Qwen/Qwen2.5-1.5B-Instruct")
```

The base model is Apache-2.0 licensed.
