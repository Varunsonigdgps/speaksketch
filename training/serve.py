"""Serve the fine-tuned metro ticket parser on the GPU.

POST /parse {"state": {"from": ..., "to": ..., "count": 1}, "said": "rajiv chowk se hauz khas"}
-> {"intent": "book", "from": "Rajiv Chowk", "to": "Hauz Khas", "count": null, "ms": 180}
"""
import json
import os
import re
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock

import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

MODEL = os.environ.get("MODEL", "/models/metro-parser")
ADAPTER = os.environ.get("ADAPTER", "/adapter")
SYSTEM = open(os.environ.get("SYSTEM_PROMPT", "/data/system-prompt.txt"), encoding="utf-8").read()


def build_from_adapter():
    """No trained model here yet: download the base model, apply the adapter from the repo, save the result."""
    from peft import PeftModel

    with open(f"{ADAPTER}/adapter_config.json", encoding="utf-8") as f:
        base = json.load(f)["base_model_name_or_path"]
    print(f"building {MODEL} from {base} + {ADAPTER} (first start only)", flush=True)
    m = AutoModelForCausalLM.from_pretrained(base, torch_dtype=torch.bfloat16)
    m = PeftModel.from_pretrained(m, ADAPTER).merge_and_unload()
    m.save_pretrained(MODEL, safe_serialization=True)
    AutoTokenizer.from_pretrained(base).save_pretrained(MODEL)


if not os.path.exists(f"{MODEL}/config.json"):
    build_from_adapter()

tok = AutoTokenizer.from_pretrained(MODEL)
model = AutoModelForCausalLM.from_pretrained(MODEL, torch_dtype=torch.bfloat16, device_map={"": 0}).eval()
lock = Lock()


@torch.no_grad()
def parse(state, said, lang="auto"):
    user = (f"state: from={state.get('from') or 'none'}; to={state.get('to') or 'none'}; count={state.get('count', 1)}; "
            f"lang={lang}\nsaid: {said}")
    prompt = tok.apply_chat_template([{"role": "system", "content": SYSTEM}, {"role": "user", "content": user}],
                                     tokenize=False, add_generation_prompt=True)
    enc = tok(prompt, return_tensors="pt").to(0)
    with lock:
        out = model.generate(**enc, max_new_tokens=60, do_sample=False, pad_token_id=tok.eos_token_id)
    text = tok.decode(out[0][enc["input_ids"].shape[1]:], skip_special_tokens=True)
    m = re.search(r"\{.*\}", text, re.S)
    return json.loads(m.group(0))


class Handler(BaseHTTPRequestHandler):
    def _send(self, code, body):
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self._send(200, {"ok": True, "model": MODEL})

    def do_POST(self):
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}")
            t = time.time()
            result = parse(body.get("state") or {}, str(body.get("said", ""))[:400], str(body.get("lang") or "auto")[:8])
            result["ms"] = round((time.time() - t) * 1000)
            self._send(200, result)
        except Exception as e:  # noqa: BLE001
            self._send(500, {"error": str(e)[:300]})

    def log_message(self, *args):
        pass


parse({"from": None, "to": None, "count": 1}, "warm up")
print(f"metro parser ready on :8000 ({MODEL})", flush=True)
ThreadingHTTPServer(("0.0.0.0", 8000), Handler).serve_forever()
