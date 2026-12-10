# PureStem — Privacy-First AI Music Remover PWA

> **Separate Vocals. Keep the Music.**  
> A production-grade Progressive Web App (PWA) for real AI music source separation with zero cloud retention, no accounts, and direct device downloads.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-purestem.vercel.app-7928CA?style=for-the-badge&logo=vercel&logoColor=white)](https://purestem.vercel.app/)
[![Backend API](https://img.shields.io/badge/Backend%20API-Render%20Cloud-46E3B7?style=for-the-badge&logo=render&logoColor=black)](https://purestem-backend.onrender.com/api/health)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)

---

## 🌐 Live Deployments

- **Frontend (Web Application)**: [https://purestem.vercel.app/](https://purestem.vercel.app/)
- **Backend (AI Demucs Engine)**: [https://purestem-backend.onrender.com/](https://purestem-backend.onrender.com/)
- **Backend Health Check**: [https://purestem-backend.onrender.com/api/health](https://purestem-backend.onrender.com/api/health)
- **Interactive Swagger API Docs**: [https://purestem-backend.onrender.com/docs](https://purestem-backend.onrender.com/docs)

---

## 🎵 Features & Capabilities

- **State-of-the-Art Source Separation**:
  - **Meta HTDemucs Hybrid Transformer Engine**: Real AI separation of songs into isolated vocals and accompaniment stems without volume suppression or center-cancellation artifacts.
  - **Client-Side Web Audio DSP Engine**: Runs 100% in-browser inside a background Web Worker for private, offline-capable processing on devices without Python.
- **Smart Vocal Gap Trimming (Continuous Vocals)**:
  - Automatically identifies long instrumental breaks and non-vocal pauses (> 2.0s) and trims them to 0.8s breath pauses with smooth equal-power cosine crossfading.
  - Generates both **Original Timing Vocals** and **Gap-Trimmed Continuous Vocals**.
- **Download Original (Unedited) File**:
  - Option on the Results screen to download the exact unedited source audio file (both for uploaded tracks and YouTube conversions) without any AI processing or trimming applied.
- **Background Multitasking & Audio Player**:
  - Listen to saved songs in the Library while simultaneously separating new tracks in the background.
  - Persistent volume slider settings, stepper controls, mute toggle, and mini-player banner.
  - Track shuffle, sequential auto-play, and seamless track looping.
- **Offline Device Library**:
  - Automatically saves isolated tight vocal tracks into device storage via IndexedDB.
  - Full offline playback capability with no internet connection required.
  - Delete and management controls with automatic deduplication.
- **Strict Privacy Architecture**:
  - No user accounts, registration, passwords, or emails.
  - No tracking, advertising cookies, or analytics.
  - **Clear Session**: One-click instant purge of all active buffers, Blob URLs, Web Audio contexts, and transient server scratchpad files.
  - Automated background sweep purging abandoned server-side jobs after 10 minutes.
- **Audio Source Ingestion**:
  - **Direct File Upload**: Supports MP3, WAV, FLAC, M4A, AAC, OGG, and OPUS up to 150MB. Includes drag-and-drop and mobile file picker support.
  - **YouTube Link Extraction**: Recognizes standard watch URLs, `youtu.be`, and YouTube Shorts. Streams and isolates audio directly on the backend.
- **Dual Interactive Audio Players**:
  - Isolated Vocals card & Instrumental Accompaniment card.
  - Web Audio API real-time frequency analysis.
  - Mutual-exclusion playback to prevent stem collision.
  - Fine-grained seek bar, volume control, and time counters.
- **Export & Direct Downloads**:
  - Lossless 16-bit PCM WAV export.
  - High-definition 320kbps MP3 export.
  - Dual-track bundled `.ZIP` archive with embedded separation manifest.
- **Installable PWA**:
  - Modern custom brand vector logo and responsive favicon suite (`favicon.svg`, `apple-touch-icon.png`, PWA icons).
  - Web App Manifest (`public/manifest.webmanifest`) supporting standalone display mode on iOS, Android, and Desktop.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend Framework** | Angular 22 (Standalone components, Zoneless signals, TypeScript strict mode) |
| **Hosting (Frontend)** | Vercel Global Edge Network ([vercel.json](vercel.json)) |
| **Styling** | Tailwind CSS v4, custom dark luxury aesthetic |
| **Audio Processing** | Web Audio API, Web Workers, HTML5 Audio |
| **PWA & Offline** | Angular Service Worker (`@angular/pwa`), IndexedDB, Web App Manifest |
| **Packaging** | JSZip for client-side archive creation |
| **Backend AI Engine** | Python 3.11+, FastAPI, Uvicorn, PyTorch, Meta Demucs 4.1.0 (HTDemucs), FFmpeg, yt-dlp |
| **Hosting (Backend)** | Render Cloud Docker Web Service ([Dockerfile](Dockerfile)) |

---

## 🚀 Local Development Setup

### Prerequisites

- **Node.js**: v18+ (tested on v24.20.0)
- **npm**: v9+ (tested on v11.19.0)
- **Python**: v3.10+ (tested on Python 3.11.9)
- **FFmpeg**: Installed and available in your system `PATH` (optional for browser DSP mode, required for Demucs backend).

---

### Quick Start (Recommended — Single Command)

Start both the AI Backend (`http://127.0.0.1:8000`) and Angular Frontend (`http://127.0.0.1:4200`) together with one command:

```bash
# Option A: npm script
npm run dev

# Option B: Python launcher directly (supports --reload, --no-open, --check)
python scripts/start_local.py

# Option C: Windows double-click or PowerShell
.\start-local.ps1
# or double-click start-local.bat
```

### Shareable 1-Click Portable Windows App (`PureStem.exe` + `.zip`)

To package the entire frontend, AI backend, embedded Python, PyTorch/HTDemucs model weights, FFmpeg, and Deno into a single shareable `.zip` that anyone can run on Windows with 1 click (no Python/Node/FFmpeg install required):

```bash
npm run package:desktop
# or: python scripts/build_desktop_bundle.py
```

This creates `dist/PureStem-Portable-win64.zip`. The recipient simply extracts it and double-clicks `PureStem.exe` (uses their own home IP, and optionally reads their `www.youtube.com_cookies.txt` or `cookies_browser.txt` placed in the same folder).

### Manual Setup (Two Terminals)

#### Step 1: Install Dependencies

```bash
cd musicremover
npm install
```

---

### Step 2: Start the AI Backend (FastAPI + Demucs)

In a terminal window:

```bash
# Start FastAPI backend locally on port 8000
python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Verify backend health at: [http://127.0.0.1:8000/api/health](http://127.0.0.1:8000/api/health)

---

### Step 3: Start the Angular Frontend

In a second terminal window:

```bash
npm start
# or: npx ng serve --host 127.0.0.1 --port 4200
```

Open your browser and navigate to: **[http://127.0.0.1:4200](http://127.0.0.1:4200)**

---

## ☁️ Deployment Guide

### Frontend Deployment (Vercel)

The repository includes a ready-to-use [`vercel.json`](vercel.json):

1. Import your GitHub repository into [Vercel](https://vercel.com).
2. Set Build Settings:
   - **Framework Preset**: `Other` (or Angular)
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist/purestem/browser`
3. Click **Deploy**.

### Backend Deployment (Render Free Cloud Docker)

The repository includes a production-ready [`Dockerfile`](Dockerfile) with `ffmpeg` and memory-optimized Demucs segment chunking:

1. Create a free account on [Render](https://render.com).
2. Click **New +** → **Web Service** → Connect your GitHub repository.
3. Select **Docker** environment and **Free** instance type.
4. Click **Deploy Web Service**.
5. Copy your Render URL and connect it in the frontend via **Server URL** or in [`src/environments/environment.prod.ts`](src/environments/environment.prod.ts).

#### Cloud YouTube Extraction Notes (Render / HF Spaces)

YouTube actively blocks shared datacenter IPs from anonymous extraction (`Failed to extract any player response` / bot verification). The Docker image includes **Deno**, **`yt-dlp[default,curl-cffi]`** (with `yt-dlp-ejs`), and **`bgutil-ytdlp-pot-provider`** (PO Token generator in Deno script mode) out of the box. If your cloud IP range is still restricted by YouTube, configure one of these optional environment variables on Render:

- `YOUTUBE_PROXY`: Residential/ISP proxy URL (most reliable on datacenter hosts)
- `YOUTUBE_COOKIES`: Fresh Netscape `cookies.txt` content (or base64-encoded), or upload `/etc/secrets/www.youtube.com_cookies.txt` as a Render Secret File
- `POT_PROVIDER_URL`: External `bgutil` PO-token server URL if you prefer an external HTTP provider

---

## 🧪 Running Automated Tests

### Frontend Unit & Integration Tests (Angular + Vitest)

Runs 19 comprehensive unit tests covering session management, audio format validation, YouTube URL parsing, byte/time formatting, and root component rendering:

```bash
npx ng test purestem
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
| `POST` | `/api/jobs` | Accepts `multipart/form-data` audio file, initializes async Demucs separation job. |
| `POST` | `/api/jobs/youtube` | Accepts `{ "url": "https://..." }` for YouTube stream extraction and separation. |
| `GET` | `/api/jobs/{id}` | Retrieves transient job progress (`0% - 100%`), current stage, and track readiness. |
| `GET` | `/api/jobs/{id}/stream/{track}?format=wav` | Streams isolated stem (`vocals`, `vocals_trimmed`, `instrumental`, `original`, or `zip`). |
| `POST` | `/api/jobs/{id}/cleanup` | Immediately purges server files after successful download. |
| `DELETE` | `/api/jobs/{id}` | Aborts ongoing processing and immediately removes all transient files on disk. |

---

## 🔒 Privacy & Data Retention Policy

1. **Zero Retention**: User audio is processed purely in transient memory or private per-job scratchpad directories (`tempfile.gettempdir() / purestem_jobs / {job_id}`).
2. **Immediate Purge**: Triggering **Clear Session** or cancelling a task sends an immediate `DELETE` request, erasing all stems and input files from disk.
3. **Automated Sweep**: Any abandoned job older than 10 minutes is automatically deleted by a background daemon.
4. **No Service Worker Caching**: Audio files, stream endpoints, and API responses are explicitly excluded from PWA Service Worker caches.
5. **Direct Device Export**: Audio is downloaded straight to your local device file system using native browser APIs.

---

## 📄 License

- PureStem Application: [MIT License](LICENSE)
- Meta Demucs: Creative Commons Attribution-NonCommercial 4.0 International / MIT (see [Facebook Research Demucs](https://github.com/facebookresearch/demucs))
