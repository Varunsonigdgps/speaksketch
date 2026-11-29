"""Fine-tune Qwen2.5-1.5B-Instruct with LoRA to turn spoken Delhi Metro ticket requests into JSON.

Run (from the repo root):
  docker compose -f training/docker-compose.yml run --rm train
"""
import json
import os
import time

import torch
from datasets import load_dataset
from peft import LoraConfig, get_peft_model
from transformers import (AutoModelForCausalLM, AutoTokenizer, DataCollatorForSeq2Seq, Trainer,
                          TrainingArguments)

BASE = os.environ.get("BASE_MODEL", "Qwen/Qwen2.5-1.5B-Instruct")
DATA = os.environ.get("DATA_DIR", "/data")
OUT = os.environ.get("OUT_DIR", "/models/metro-parser")
EPOCHS = float(os.environ.get("EPOCHS", "2"))
MAX_LEN = 384

tok = AutoTokenizer.from_pretrained(BASE)
tok.pad_token = tok.pad_token or tok.eos_token


def encode(example):
    """Tokenise one chat; only the assistant's JSON answer is learned (prompt tokens are masked)."""
    msgs = example["messages"]
    prompt = tok.apply_chat_template(msgs[:-1], tokenize=False, add_generation_prompt=True)
    full = prompt + msgs[-1]["content"] + tok.eos_token
    p_ids = tok(prompt, add_special_tokens=False)["input_ids"]
    ids = tok(full, add_special_tokens=False)["input_ids"][:MAX_LEN]
    labels = [-100] * len(p_ids) + ids[len(p_ids):]
    return {"input_ids": ids, "attention_mask": [1] * len(ids), "labels": labels[:len(ids)]}


ds = load_dataset("json", data_files={"train": f"{DATA}/train.jsonl", "val": f"{DATA}/val.jsonl"})
ds = ds.map(encode, remove_columns=["messages"])
print(f"train {len(ds['train'])}  val {len(ds['val'])}  longest {max(len(x) for x in ds['train']['input_ids'])} tokens")

model = AutoModelForCausalLM.from_pretrained(BASE, torch_dtype=torch.bfloat16, device_map={"": 0})
model.enable_input_require_grads()
model = get_peft_model(model, LoraConfig(
    r=16, lora_alpha=32, lora_dropout=0.05, task_type="CAUSAL_LM",
    target_modules=["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"],
))
model.print_trainable_parameters()

args = TrainingArguments(
    output_dir=f"{OUT}-checkpoints",
    num_train_epochs=EPOCHS,
    per_device_train_batch_size=4,
    gradient_accumulation_steps=4,
    per_device_eval_batch_size=2,
    gradient_checkpointing=True,
    gradient_checkpointing_kwargs={"use_reentrant": False},
    learning_rate=2e-4,
    lr_scheduler_type="cosine",
    warmup_ratio=0.05,
    bf16=True,
    logging_steps=25,
    eval_strategy="steps",
    eval_steps=250,
    save_strategy="steps",
    save_steps=250,
    save_total_limit=1,
    report_to="none",
    dataloader_num_workers=0,
)
trainer = Trainer(model=model, args=args, train_dataset=ds["train"], eval_dataset=ds["val"],
                  data_collator=DataCollatorForSeq2Seq(tok, padding=True, label_pad_token_id=-100))

start = time.time()
# Resume from the last checkpoint if an earlier run was interrupted
has_ckpt = os.path.isdir(args.output_dir) and any(d.startswith("checkpoint-") for d in os.listdir(args.output_dir))
trainer.train(resume_from_checkpoint=has_ckpt or None)
minutes = (time.time() - start) / 60
final_eval = trainer.evaluate()
print(f"training took {minutes:.1f} min, val loss {final_eval['eval_loss']:.4f}")

# Save the small LoRA adapter, then a merged full model for fast serving
model.save_pretrained(f"{OUT}-adapter")
merged = model.merge_and_unload()
merged.save_pretrained(OUT, safe_serialization=True)
tok.save_pretrained(OUT)
with open(f"{OUT}/training-info.json", "w") as f:
    json.dump({"base": BASE, "epochs": EPOCHS, "minutes": round(minutes, 1), "val_loss": final_eval["eval_loss"],
               "train_examples": len(ds["train"])}, f, indent=2)
print("saved", OUT)
