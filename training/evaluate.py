"""Score a model on the held-out test set and the hand-written test sets, with a per-language breakdown.

  docker compose -f training/docker-compose.yml run --rm eval
  docker compose -f training/docker-compose.yml run --rm -e MODEL=/models/metro-parser-v2 eval
"""
import json
import os
import re
import time
from collections import defaultdict

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

MODEL = os.environ.get("MODEL", "/models/metro-parser")
DATA = os.environ.get("DATA_DIR", "/data")
SYSTEM = open(f"{DATA}/system-prompt.txt", encoding="utf-8").read()
LIMIT = int(os.environ.get("LIMIT", "0"))

tok = AutoTokenizer.from_pretrained(MODEL)
tok.padding_side = "left"
tok.pad_token = tok.pad_token or tok.eos_token
model = AutoModelForCausalLM.from_pretrained(MODEL, torch_dtype=torch.bfloat16, device_map={"": 0}).eval()


def user_msg(state, said, lang="auto"):
    return (f"state: from={state.get('from') or 'none'}; to={state.get('to') or 'none'}; count={state.get('count', 1)}; "
            f"lang={lang}\nsaid: {said}")


def load_cases():
    """Each case: (user message, expected, group label)."""
    sets = {}
    rows = [json.loads(l) for l in open(f"{DATA}/test.jsonl", encoding="utf-8")]
    sets["held-out test (template)"] = [
        (r["messages"][1]["content"], json.loads(r["messages"][2]["content"]), f"{r['meta']['lang']}/{r['meta']['form']}") for r in rows]
    hand = json.load(open(f"{DATA}/handwritten-test.json", encoding="utf-8"))
    sets["hand-written test (English/Hinglish/Tanglish)"] = [(user_msg(h["state"], h["said"]), h["expect"], "mixed") for h in hand]
    multi_path = f"{DATA}/handwritten-multilingual.json"
    if os.path.exists(multi_path):
        multi = json.load(open(multi_path, encoding="utf-8"))
        sets["hand-written test (9 Indian languages)"] = [
            (user_msg(h["state"], h["said"], h["lang"]), h["expect"], h["lang"]) for h in multi]
    if LIMIT:
        sets = {k: v[:LIMIT] for k, v in sets.items()}
    return sets


@torch.no_grad()
def predict(batch):
    prompts = [tok.apply_chat_template([{"role": "system", "content": SYSTEM}, {"role": "user", "content": u}],
                                       tokenize=False, add_generation_prompt=True) for u in batch]
    enc = tok(prompts, return_tensors="pt", padding=True).to(0)
    out = model.generate(**enc, max_new_tokens=60, do_sample=False, pad_token_id=tok.pad_token_id)
    return [tok.decode(o[enc["input_ids"].shape[1]:], skip_special_tokens=True) for o in out]


def parse(text):
    m = re.search(r"\{.*\}", text, re.S)
    try:
        return json.loads(m.group(0)) if m else None
    except Exception:
        return None


report = {"model": MODEL}
for name, cases in load_cases().items():
    fields = {"valid_json": 0, "intent": 0, "from": 0, "to": 0, "count": 0, "all_correct": 0}
    groups = defaultdict(lambda: [0, 0])
    misses, start = [], time.time()
    for i in range(0, len(cases), 16):
        chunk = cases[i:i + 16]
        for (u, exp, group), raw in zip(chunk, predict([c[0] for c in chunk])):
            groups[group][1] += 1
            got = parse(raw)
            if got is None:
                misses.append((u, exp, raw))
                continue
            fields["valid_json"] += 1
            ok = {k: got.get(k) == exp.get(k) for k in ("intent", "from", "to", "count")}
            for k, v in ok.items():
                fields[k] += v
            if all(ok.values()):
                fields["all_correct"] += 1
                groups[group][0] += 1
            else:
                misses.append((u, exp, got))
    n = len(cases)
    report[name] = {k: round(100 * v / n, 1) for k, v in fields.items()} | {"n": n}
    report[name]["by_group"] = {g: f"{c}/{t} ({round(100 * c / t)}%)" for g, (c, t) in sorted(groups.items())}
    print(f"\n== {name}: {n} cases ({(time.time() - start) * 1000 / n:.0f} ms each, batched) ==")
    for k, v in report[name].items():
        if k != "by_group":
            print(f"  {k:14} {v}")
    if len(groups) > 1:
        print("  by language/script: " + "  ".join(f"{g} {v}" for g, v in report[name]["by_group"].items()))
    for u, exp, got in misses[:12]:
        print("  MISS:", u.split("said: ")[-1], "| expected", json.dumps(exp, ensure_ascii=False), "| got", got)

os.makedirs("/models/reports", exist_ok=True)
tag = os.path.basename(MODEL.rstrip("/")) if MODEL.startswith("/models") else "base"
json.dump(report, open(f"/models/reports/eval-{tag}.json", "w", encoding="utf-8"), indent=2, ensure_ascii=False)
