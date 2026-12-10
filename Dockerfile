FROM python:3.11-slim

# Set environment variables
ENV PYTHONUNBUFFERED=1 \
    DEBIAN_FRONTEND=noninteractive \
    PORT=8000 \
    HOST=0.0.0.0 \
    TORCH_HOME=/app/cache/torch \
    HF_HOME=/app/cache/huggingface \
    OMP_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    PURESTEM_LOW_MEMORY=1 \
    PURESTEM_TEMP_DIR=/app/tmp_jobs \
    DENO_DIR=/opt/deno-cache \
    BGUTIL_SERVER_HOME=/opt/bgutil-ytdlp-pot-provider/server

WORKDIR /app

# Install system dependencies (ffmpeg for Demucs, git/curl/ca-certificates, nodejs fallback)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    git \
    curl \
    ca-certificates \
    nodejs \
    && rm -rf /var/lib/apt/lists/*

# Install Deno for yt-dlp EJS JS challenge solving & bgutil PO Token script mode
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno

# Install PyTorch CPU first to keep image lean
RUN pip install --no-cache-dir torch torchaudio --index-url https://download.pytorch.org/whl/cpu

# Install application dependencies (including yt-dlp[default,curl-cffi] and bgutil plugin)
COPY backend/requirements.txt requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Pre-install bgutil PO Token provider server (v2.0.2 matching pip plugin) in Deno script mode
RUN mkdir -p /opt/deno-cache && \
    git clone --depth 1 --branch 2.0.2 https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git /opt/bgutil-ytdlp-pot-provider && \
    cd /opt/bgutil-ytdlp-pot-provider/server && \
    (deno install --allow-scripts=npm:canvas --frozen || deno install --frozen)

# Copy backend application source
COPY backend/ /app/backend/

# Pre-download HTDemucs model weights so first request is instant
RUN python -c "import demucs.pretrained; demucs.pretrained.get_model('htdemucs')"

# Create non-root user (recommended for Render / Hugging Face Spaces)
RUN useradd -m -u 1000 appuser && \
    mkdir -p /app/cache /app/tmp_jobs /tmp/purestem_jobs && \
    chown -R appuser:appuser /app /tmp/purestem_jobs /opt/bgutil-ytdlp-pot-provider /opt/deno-cache
USER appuser

EXPOSE 8000

CMD ["sh", "-c", "uvicorn backend.app:app --host 0.0.0.0 --port ${PORT:-8000}"]
