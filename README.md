# PureStem — Instrument-Free Voice Player & AI Music Remover

> **Love the Song. Silence Every Instrument.**  
> Listen to any song or YouTube track completely free of background instruments — keeping only crisp, uninterrupted human vocals. Privacy-first Progressive Web App + Portable Windows Desktop App.

[![Live Demo](https://img.shields.io/badge/Live%20App-purestem.infivva.com-7928CA?style=for-the-badge&logo=vercel&logoColor=white)](https://purestem.infivva.com/)
[![Backend API](https://img.shields.io/badge/AI%20Engine-Hugging%20Face%20Spaces-FFD21E?style=for-the-badge&logo=huggingface&logoColor=black)](https://adhilansari-purestem-api.hf.space/api/health)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)

---

## 🌐 Live URLs & Endpoints

| Service | URL |
|---|---|
| **Frontend Web App** | [https://purestem.infivva.com/](https://purestem.infivva.com/) |
| **Primary AI Backend (HF Spaces)** | [https://adhilansari-purestem-api.hf.space/](https://adhilansari-purestem-api.hf.space/) |
| **Backend Health Check** | [https://adhilansari-purestem-api.hf.space/api/health](https://adhilansari-purestem-api.hf.space/api/health) |
| **Interactive Swagger API Docs** | [https://adhilansari-purestem-api.hf.space/docs](https://adhilansari-purestem-api.hf.space/docs) |
| **Windows Portable App Releases** | [https://github.com/adhilansari/musicremover/releases](https://github.com/adhilansari/musicremover/releases) |

> [!NOTE]
> The **Download Windows Installer (.EXE)** button in the frontend uses `desktopReleaseUrl` in [`src/environments/environment.prod.ts`](src/environments/environment.prod.ts) (or serves `/api/desktop/download` directly when running locally). If `adhilansari/musicremover` is **private**, public release downloads return `404 Not Found` — either make the repository public and attach `dist/PureStem-Setup-win64.exe` to a Release, or point `desktopReleaseUrl` to a separate public releases repo.

---

## 🎵 Features & Capabilities

- **Instrument-Free Vocal Isolation**:
  - **Meta HTDemucs Hybrid Transformer Engine**: Cleanly lifts away drums, guitars, bass, and synths to isolate pure human voice without phasey center-cancellation artifacts.
  - **In-Browser Web Audio DSP Engine**: Runs 100% locally inside a client-side Web Worker for instant offline processing when no backend is connected.
- **Breath-Flow Vocal Mode (Smart Gap Trimming)**:
  - Automatically detects long non-vocal pauses (> 2.0s) and smoothly trims them down to natural 0.8s breath pauses using equal-power cosine crossfades.
  - Lets you switch live between **Continuous Vocal (Gaps Trimmed)** and **Original Timing Vocals**.
- **Mobile-Resilient Resume & Recovery**:
  - Persists active job metadata in `localStorage` with `visibilitychange` wake-up polling and transient retry tolerance, offering one-tap **Resume Task** / **Retry** if a mobile browser suspends or disconnects.
- **Offline Device Library**:
  - Automatically saves your isolated continuous vocals locally via OPFS / IndexedDB for offline playback anywhere—with background multitasking, shuffle, repeat modes, persistent volume, and mini-player controls.
- **Download Original (Unedited) & Vocal Archive**:
  - Export Lossless 16-bit PCM WAV or 320kbps MP3, download **Vocal Tracks (.ZIP)** generated on-device via JSZip, or fetch the unedited original audio on-demand.
- **Light-First Studio Aesthetic + Dark Mode**:
  - Clean pastel light theme by default (`#f8f7fc` backdrop with subtle dot-grid, ambient orbs, acoustic SVG waves, and grain texture) with an instant Light/Dark header toggle.
- **Installable Windows Desktop App (`PureStem-Setup-win64.exe`) & Installable PWA**:
  - Standalone Windows 10/11 (64-bit) 1-click installer & native WebView2 desktop window (`PureStem.exe`) with zero terminal window, automatic backend shutdown on exit, Desktop & Start Menu shortcuts, embedded Python 3.11, PyTorch, Demucs, pre-cached HTDemucs weights, FFmpeg, Deno, and `yt-dlp`.
  - macOS, Linux, iOS, and Android users can install PureStem directly as a cross-platform PWA from their browser.

---

## 🛠️ Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend Framework** | Angular 22 (Standalone components, Zoneless signals, TypeScript strict mode) |
| **Frontend Hosting** | Vercel Global Edge Network ([vercel.json](vercel.json)) |
| **Styling** | Tailwind CSS v4 (Light-first glassmorphic UI with Dark mode support) |
| **Audio & Storage** | Web Audio API, Web Workers, HTML5 Audio, OPFS / IndexedDB, JSZip |
| **PWA & Offline** | Angular Service Worker (`@angular/pwa`), Web App Manifest ([manifest.webmanifest](public/manifest.webmanifest)) |
| **Backend AI Engine** | Python 3.11+, FastAPI, Uvicorn, PyTorch, Meta Demucs (HTDemucs), FFmpeg, yt-dlp, Deno |
| **Cloud Backend Hosting** | Hugging Face Spaces (`hf_space/`) & Docker ([Dockerfile](Dockerfile)) |

---

## 🚀 Local Development Setup

### Prerequisites

- **Node.js**: v18+ (tested on v24+)
- **npm**: v9+
- **Python**: v3.10+ (tested on Python 3.11)
- **FFmpeg**: Installed and available in system `PATH` (required for Demucs backend MP3/audio extraction)

### Quick Start (Single Command)

Start both the AI Backend (`http://127.0.0.1:8000`) and Angular Frontend (`http://127.0.0.1:4200`) together:

```bash
# Option A: npm script
npm run dev

# Option B: Python launcher (--reload, --no-open, --check)
python scripts/start_local.py

# Option C: Windows double-click / PowerShell
.\start-local.ps1
# or double-click start-local.bat
```

### Build the Windows Desktop App & Installer (`PureStem-Setup-win64.exe`)

Package the compiled Angular desktop UI, backend, embedded Python, PyTorch + HTDemucs model weights, FFmpeg, Deno, native WebView2 GUI `PureStem.exe`, and Inno Setup installer:

```bash
# Full clean build from scratch
npm run package:desktop

# Fast rebuild (reuses existing embedded Python, FFmpeg & model cache)
npm run package:desktop:fast
```

Outputs `dist/PureStem-Setup-win64.exe` (and `dist/PureStem-Portable/PureStem.exe`; pass `--with-zip` to also generate `dist/PureStem-Portable-win64.zip`). Double-click `PureStem-Setup-win64.exe` to install PureStem with Desktop & Start Menu shortcuts and clean uninstaller.

#### Automated GitHub Release Upload (No `gh` CLI Required)

Use [`scripts/release_desktop.py`](scripts/release_desktop.py) with `GITHUB_TOKEN` (set in PowerShell or in a git-ignored `.env.release` file):

```powershell
$env:GITHUB_TOKEN = "<your-github-token>"
python scripts/release_desktop.py --tag v1.0.0 --make-public
# Future updates (rebuilds bundle + publishes new release):
python scripts/release_desktop.py --tag v1.0.1 --fast-build
```

### Manual Setup (Two Terminals)

```bash
# 1. Install dependencies
npm install
pip install -r backend/requirements.txt

# 2. Terminal 1 — Backend API
python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000

# 3. Terminal 2 — Angular UI
npm start
```

Open **[http://127.0.0.1:4200](http://127.0.0.1:4200)** in your browser.

---

## 🔐 Secrets & Environment Variables Guide

> [!CAUTION]
> **Never commit personal cookies, proxies, `.env` files, or API tokens to Git** (especially before making a repository public). `.gitignore` excludes `*cookies.txt`, `*.cookie`, `.env`, `.env.*`, `/dist`, `/build_cache`, and `__pycache__/`.

### Optional Backend Environment Variables (Cloud / HF Spaces / Render)

Configure these ONLY in your hosting provider's **Secrets / Environment Variables** dashboard (or HF Spaces Settings → **Variables and secrets**):

| Variable | Visibility | Purpose |
|---|---|---|
| `HF_TOKEN` | Secret | Higher Hugging Face Hub download rate limits for HTDemucs model weights. |
| `YOUTUBE_PROXY` | Secret | Residential/ISP proxy URL (`http://user:pass@host:port`) if cloud datacenter IPs trigger YouTube bot checks. |
| `YOUTUBE_COOKIES` | Secret | Fresh Netscape `cookies.txt` text (raw or base64-encoded) from an incognito/dedicated browser session. |
| `POT_PROVIDER_URL` | Variable | External `bgutil` PO-Token HTTP server URL (defaults to bundled `script-deno` mode). |
| `PURESTEM_STATIC_DIR` | Variable | Override path for compiled frontend UI in standalone desktop mode. |
| `PURESTEM_TEMP_DIR` | Variable | Override scratch directory for transient separation jobs. |

### Local Desktop YouTube Cookies

When running locally via `start-local` or `PureStem.exe`, your home ISP IP usually works without cookies. If needed, either:
- Place `www.youtube.com_cookies.txt` in `%LocalAppData%\PureStem\` (or next to `PureStem.exe`), **OR**
- Create `cookies_browser.txt` in `%LocalAppData%\PureStem\` containing a single browser name (`edge`, `chrome`, `firefox`, or `brave`).

---

## ☁️ Deployment Guide

### Frontend (Vercel)

Configured via [`vercel.json`](vercel.json):
- **Build Command**: `npm run build`
- **Output Directory**: `dist/purestem/browser`
- **Backend Target**: Configured in [`src/environments/environment.prod.ts`](src/environments/environment.prod.ts) (`apiUrl`) and overrideable at runtime via **Server URL** in the UI.

### Backend (Hugging Face Spaces — Recommended)

Deploy the files inside [`hf_space/`](hf_space/) (`app.py`, `audio_utils.py`, `youtube_extractor.py`, `requirements.txt`, `packages.txt`, `README.md`) to a Gradio/FastAPI Space (16 GB RAM Free tier / ZeroGPU), and set any optional secrets (`YOUTUBE_COOKIES`, `YOUTUBE_PROXY`, `HF_TOKEN`) in Space Settings.

### Backend (Docker / Render)

Use [`Dockerfile`](Dockerfile) for containerized Docker deployments with FFmpeg, Deno, and chunked low-memory Demucs inference (`MAX_RAM_MB` / sequential chunking).

---

## 🧪 Automated Tests & Production Build

```bash
# Backend integration tests (FastAPI + Demucs + YouTube extractor helpers)
python -m unittest backend/test_backend.py -v

# Frontend unit & integration tests (Vitest + Angular)
npx ng test --watch=false

# Verify HF Space entrypoint syntax
python -m py_compile hf_space/app.py

# Production web build
npm run build
```

---

## 📡 API Reference

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Engine status, compute device (`cpu`/`cuda`), `yt-dlp`/Deno status, privacy notice. |
| `POST` | `/api/jobs` | Upload an audio file (`multipart/form-data`) for HTDemucs vocal isolation. |
| `POST` | `/api/jobs/youtube` | Submit `{ "url": "https://...", "title"?: "..." }` for YouTube extraction & isolation. |
| `GET` | `/api/jobs/{id}` | Poll job progress (`0% - 100%`), stage, durations, and available tracks. |
| `GET` | `/api/jobs/{id}/stream/{track}?format=wav` | Stream `vocals`, `vocals_trimmed`, `original`, or `zip` (`mp3` or `wav`). |
| `POST` | `/api/jobs/{id}/cleanup` | Immediately purge temporary job files after download. |
| `DELETE` | `/api/jobs/{id}` | Cancel an active job and delete all transient scratch files. |
| `GET` | `/api/desktop/info` | Check if a local `PureStem-Setup-win64.exe` (or `.zip`) build is available to serve. |
| `GET` | `/api/desktop/download` | Download the local Windows desktop installer when hosted on the backend. |

---

## 🔒 Privacy & Data Retention

1. **Zero Cloud Retention**: Audio lives strictly in transient per-job scratch directories (`tempfile.gettempdir() / purestem_jobs / {job_id}`).
2. **Immediate Purge**: Successful downloads, **Clear Session**, and task cancellations erase server-side job files immediately.
3. **10-Minute Auto-Sweep**: Background cleanup thread removes any abandoned temporary directories older than 10 minutes.
4. **No Analytics or Tracking**: Zero cookies, zero user accounts, and no service-worker caching of user audio streams.

---

## 📄 License

- PureStem Application: [MIT License](LICENSE)
- Meta Demucs: See [Facebook Research Demucs](https://github.com/facebookresearch/demucs)
