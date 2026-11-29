# GPU image for fine-tuning and serving the Delhi Metro ticket parser.
FROM pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime

RUN pip install --no-cache-dir \
    transformers==4.46.3 \
    peft==0.13.2 \
    accelerate==1.1.1 \
    datasets==3.1.0

WORKDIR /work
ENV HF_HOME=/models/hf-cache PYTHONUNBUFFERED=1 TOKENIZERS_PARALLELISM=false PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True
COPY train.py evaluate.py serve.py ./
