FROM python:3.11-slim

# Set environment variables
ENV PYTHONUNBUFFERED=1 \
    DEBIAN_FRONTEND=noninteractive \
    PORT=8000 \
    HOST=0.0.0.0 \
    TORCH_HOME=/app/cache/torch

WORKDIR /app

# Install system dependencies (ffmpeg is essential for Demucs audio conversion)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    git \
    curl \
    nodejs \
    && rm -rf /var/lib/apt/lists/*

# Install PyTorch CPU first to keep image lean
RUN pip install --no-cache-dir torch torchaudio --index-url https://download.pytorch.org/whl/cpu

# Install application dependencies
COPY backend/requirements.txt requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend application source
COPY backend/ /app/backend/

# Pre-download HTDemucs model weights so first request is instant
RUN python -c "import demucs.pretrained; demucs.pretrained.get_model('htdemucs')"

# Create non-root user (recommended for Hugging Face Spaces)
RUN useradd -m -u 1000 appuser && \
    mkdir -p /app/cache /tmp/purestem_jobs && \
    chown -R appuser:appuser /app /tmp/purestem_jobs
USER appuser

EXPOSE 8000

CMD ["sh", "-c", "uvicorn backend.app:app --host 0.0.0.0 --port ${PORT:-8000}"]
