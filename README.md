# PureStem — Privacy-First AI Music Remover PWA

> **Separate Vocals. Keep the Music.**  
> A production-grade Progressive Web App (PWA) for real AI music source separation with zero cloud retention, no accounts, and direct device downloads.

---

## 🎵 Features & Capabilities

- **State-of-the-Art Source Separation:**
  - **Meta HTDemucs Hybrid Transformer Engine:** Separates tracks into true vocal and instrumental stems (drums + bass + other accompaniment) without lossy volume attenuation.
  - **Client-Side Web Audio DSP Engine:** Runs 100% in-browser inside a background Web Worker for private, offline-capable processing on devices without Python.
- **Strict Privacy Architecture:**
  - No user accounts, registration, passwords, or emails.
  - No tracking, advertising cookies, or analytics.
  - No persistent storage of audio in databases, IndexedDB, or cloud buckets.
  - **Clear Session:** One-click instant purge of all active buffers, Blob URLs, Web Audio contexts, and transient server scratchpad files.
  - Automated 10-minute expiry daemon purging abandoned server-side jobs.
- **Audio Source Ingestion:**
  - **Direct File Upload:** Supports MP3, WAV, FLAC, M4A, AAC, OGG, and OPUS up to 150MB. Includes drag-and-drop and mobile file picker support.
  - **YouTube Link Inspection:** Recognizes standard watch URLs, `youtu.be`, and YouTube Shorts. Uses authorized YouTube oEmbed metadata inspection and informs users of access boundaries with clear upload guidance.
- **Dual Interactive Audio Players:**
  - Isolated Vocals card & Instrumental Accompaniment card.
  - Web Audio API real-time frequency analysis.
  - Mutual-exclusion playback (only one stem plays at a time to prevent audio collision).
  - Fine-grained seek bar, volume control, and time counters.
- **Export & Direct Downloads:**
  - Lossless 16-bit PCM WAV export.
  - High-definition 320kbps MP3 export.
  - Dual-track bundled `.ZIP` archive with embedded separation manifest.
- **Installable PWA:**
  - Valid Web App Manifest (`public/manifest.webmanifest`).
  - Standalone display mode support on iOS, Android, and Desktop.
  - Service worker configuration with explicit exclusion of user audio.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend Framework** | Angular 22 (Standalone components, Zoneless signals, TypeScript strict mode) |
| **Styling** | Tailwind CSS v4, custom dark luxury aesthetic |
| **Audio Processing** | Web Audio API, Web Workers, HTML5 Audio |
| **PWA & Offline** | Angular Service Worker (`@angular/pwa`), Web App Manifest |
| **Packaging** | JSZip for client-side archive creation |
| **Backend AI Engine** | Python 3.11+, FastAPI, Uvicorn, PyTorch, Meta Demucs 4.1.0 (HTDemucs), FFmpeg |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js**: v18+ (tested on v24.20.0)
- **npm**: v9+ (tested on v11.19.0)
- **Python**: v3.10+ (tested on Python 3.11.9)
- **FFmpeg**: Installed and available in your system `PATH` (optional for browser DSP mode, required for Demucs backend).

---

### Step 1: Install Frontend Dependencies

```bash
cd musicremover
npm install
```

---

### Step 2: Start the Local AI Separation Backend (FastAPI + Demucs)

In a terminal window:

```bash
# Start FastAPI backend on port 8000
python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Verify backend health at: [http://127.0.0.1:8000/api/health](http://127.0.0.1:8000/api/health)

```json
{
  "status": "ready",
  "engine": "HTDemucs (Hybrid Transformer)",
  "device": "cpu",
  "model_loaded": false,
  "privacy": "Zero-retention temporary storage"
}
```

*Note: The Demucs model checkpoint (`htdemucs`) downloads automatically from PyTorch Hub / HuggingFace on first run and caches locally in `~/.cache/torch/hub/checkpoints`.*

---

### Step 3: Start the Angular Frontend

In a second terminal window:

```bash
npm start
# or: npx ng serve --host 127.0.0.1 --port 4200
```

Open your browser and navigate to: **[http://127.0.0.1:4200](http://127.0.0.1:4200)**

---

## 🧪 Running Automated Tests

### Frontend Unit & Integration Tests (Angular + Vitest)

Runs 12 comprehensive unit tests covering session management, audio format validation, YouTube URL parsing, byte/time formatting, and root component rendering:

```bash
npx ng test --watch=false
```

### Backend Integration Tests (Python unittest)

Tests the FastAPI endpoints, file size & format validation, real Demucs stem synthesis, and verified disk purge:

```bash
python -m unittest backend/test_backend.py -v
```

### Production Build

```bash
npm run build
```

Production static assets are emitted to `dist/purestem/browser/`.

---

## 📡 API Reference (Backend Processing Service)

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Returns engine status, device (CPU/CUDA), and privacy confirmation. |
| `POST` | `/api/jobs` | Accepts `multipart/form-data` audio file, initializes async Demucs separation job, returns `{ "job_id": "..." }`. |
| `GET` | `/api/jobs/{id}` | Retrieves transient job progress (`0% - 100%`), current stage, and track readiness. |
| `GET` | `/api/jobs/{id}/stream/{track}?format=wav` | Streams isolated stem (`vocals`, `instrumental`, or `zip`) with `Cache-Control: no-store` headers. |
| `DELETE` | `/api/jobs/{id}` | Aborts ongoing processing and immediately removes all transient files on disk. |

---

## 🔒 Privacy & Data Retention Policy

1. **Zero Retention:** User audio is processed purely in transient memory or private per-job scratchpad directories (`tempfile.gettempdir() / purestem_jobs / {job_id}`).
2. **Immediate Purge:** Triggering **Clear Session** or cancelling a task sends an immediate `DELETE` request, erasing all stems and input files from disk.
3. **Automated Sweep:** Any abandoned job older than 10 minutes is automatically deleted by a background daemon.
4. **No Service Worker Caching:** Audio files, stream endpoints, and API responses are explicitly excluded from PWA Service Worker caches.
5. **Direct Device Export:** Audio is downloaded straight to your local device file system using native browser APIs.

---

## 📄 License

- PureStem Application: MIT License
- Meta Demucs: Creative Commons Attribution-NonCommercial 4.0 International / MIT (see [Facebook Research Demucs](https://github.com/facebookresearch/demucs))
