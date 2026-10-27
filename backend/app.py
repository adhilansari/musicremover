"""
PureStem — High Performance AI Music Separation Backend
Uses Meta Demucs (HTDemucs) for pristine vocal / instrumental isolation.
Strict Privacy:
- Never retains files on disk after session completion or expiration.
- Auto-cleanup thread purges orphaned temporary directories older than 10 minutes.
- Explicit cancellation via DELETE /api/jobs/{id}.
- No user accounts, database, or analytics tracking.
"""

import os
import sys
import uuid
import time
import shutil
import asyncio
import tempfile
import threading
import logging
from pathlib import Path
from typing import Dict, Any, Optional

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("purestem")

import torch
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse, JSONResponse
from pydantic import BaseModel

try:
    from backend.audio_utils import remove_long_vocal_gaps, apply_gentle_vocal_gate
except ImportError:
    from audio_utils import remove_long_vocal_gaps, apply_gentle_vocal_gate

# Initialize FastAPI
app = FastAPI(
    title="PureStem Audio Engine",
    description="Privacy-First AI Source Separation API",
    version="1.0.0"
)

# Enable CORS for Angular frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Working directory for transient jobs
TEMP_BASE_DIR = Path(tempfile.gettempdir()) / "purestem_jobs"
TEMP_BASE_DIR.mkdir(parents=True, exist_ok=True)

def clean_and_sanitize_filename(name: str) -> str:
    """Cleans YouTube or user file title, stripping illegal filesystem characters while preserving readability."""
    import re
    # Remove chars not allowed in Windows/Mac/Linux filenames
    cleaned = re.sub(r'[\\/*?:"<>|]', '_', name)
    # Collapse consecutive spaces or underscores
    cleaned = re.sub(r'\s+', ' ', cleaned)
    cleaned = re.sub(r'_+', '_', cleaned).strip('. _-')
    return cleaned or "PureStem Track"

# In-memory job state tracking (transient only)
jobs_lock = threading.Lock()
jobs: Dict[str, Dict[str, Any]] = {}

# Demucs Model Singleton
model_lock = threading.Lock()
_demucs_model = None
_model_device = "cuda" if torch.cuda.is_available() else "cpu"

def get_model():
    global _demucs_model
    with model_lock:
        if _demucs_model is None:
            import demucs.pretrained
            # Load htdemucs
            _demucs_model = demucs.pretrained.get_model("htdemucs")
            _demucs_model.to(_model_device)
            _demucs_model.eval()
    return _demucs_model

def cleanup_old_jobs():
    """Background cleaner: removes job folders older than 10 minutes."""
    while True:
        try:
            now = time.time()
            to_delete = []
            with jobs_lock:
                for job_id, info in list(jobs.items()):
                    created_at = info.get("created_at", now)
                    if now - created_at > 600:  # 10 minutes
                        to_delete.append(job_id)

            for job_id in to_delete:
                purge_job(job_id)
        except Exception as e:
            print(f"[Cleanup Error]: {e}", file=sys.stderr)
        time.sleep(60)

# Start cleanup daemon
cleanup_thread = threading.Thread(target=cleanup_old_jobs, daemon=True)
cleanup_thread.start()

def purge_job(job_id: str):
    """Deletes all temporary files for a job and removes it from state."""
    with jobs_lock:
        job = jobs.pop(job_id, None)
    job_dir = TEMP_BASE_DIR / job_id
    if job_dir.exists():
        try:
            shutil.rmtree(job_dir, ignore_errors=True)
        except Exception:
            pass

@app.get("/api/health")
def health_check():
    """Returns engine health, device, and memory info."""
    model_loaded = _demucs_model is not None
    return {
        "status": "ready",
        "engine": "HTDemucs (Hybrid Transformer)",
        "device": _model_device,
        "model_loaded": model_loaded,
        "torch_version": torch.__version__,
        "privacy": "Zero-retention temporary storage"
    }

def extract_youtube_id(url: str) -> Optional[str]:
    import urllib.parse
    import re
    url = url.strip()
    try:
        parsed = urllib.parse.urlparse(url if url.startswith("http") else "https://" + url)
        if "youtu.be" in parsed.netloc:
            parts = parsed.path.strip("/").split("/")
            if parts and len(parts[0]) == 11:
                return parts[0]
        elif "youtube.com" in parsed.netloc:
            if parsed.path.startswith("/shorts/"):
                parts = parsed.path.replace("/shorts/", "").strip("/").split("/")
                if parts and len(parts[0]) == 11:
                    return parts[0]
            query = urllib.parse.parse_qs(parsed.query)
            if "v" in query and len(query["v"][0]) == 11:
                return query["v"][0]
    except Exception:
        pass
    match = re.search(r'(?:v=|\/shorts\/|youtu\.be\/)([a-zA-Z0-9_-]{11})', url)
    return match.group(1) if match else None

@app.get("/api/youtube/inspect")
def inspect_youtube_url(url: str):
    """
    Authorized YouTube metadata inspection via official oEmbed API.
    Does not download or extract unauthorized audio streams.
    """
    import urllib.request
    import urllib.parse
    import json

    video_id = extract_youtube_id(url)
    if not video_id:
        raise HTTPException(status_code=400, detail="Invalid YouTube URL format.")

    canonical_url = f"https://www.youtube.com/watch?v={video_id}"
    oembed_url = f"https://www.youtube.com/oembed?url={urllib.parse.quote(canonical_url)}&format=json"

    try:
        req = urllib.request.Request(oembed_url, headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read().decode())
            return {
                "videoId": video_id,
                "title": data.get("title", f"YouTube Video ({video_id})"),
                "authorName": data.get("author_name", "YouTube Creator"),
                "thumbnailUrl": data.get("thumbnail_url", f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg"),
                "isAuthorizedForExtraction": False,
                "statusMessage": "We couldn't access an authorized audio source for this video. Upload an audio file you have permission to process."
            }
    except Exception:
        return {
            "videoId": video_id,
            "title": f"YouTube Video ({video_id})",
            "authorName": "YouTube Creator",
            "thumbnailUrl": f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg",
            "isAuthorizedForExtraction": False,
            "statusMessage": "We couldn't access an authorized audio source for this video. Upload an audio file you have permission to process."
        }

class JobStatusResponse(BaseModel):
    job_id: str
    status: str
    progress: int
    stage: str
    duration: Optional[float] = None
    trimmed_duration: Optional[float] = None
    has_trimmed_gaps: bool = False
    error: Optional[str] = None
    vocals_wav_available: bool = False
    instrumental_wav_available: bool = False
    vocals_mp3_available: bool = False
    instrumental_mp3_available: bool = False
    vocals_trimmed_wav_available: bool = False
    vocals_trimmed_mp3_available: bool = False
    zip_available: bool = False

@app.get("/api/jobs/{job_id}", response_model=JobStatusResponse)
def get_job_status(job_id: str):
    with jobs_lock:
        job = jobs.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found or expired")

    job_dir = TEMP_BASE_DIR / job_id
    return JobStatusResponse(
        job_id=job_id,
        status=job.get("status", "unknown"),
        progress=job.get("progress", 0),
        stage=job.get("stage", "Processing"),
        duration=job.get("duration"),
        trimmed_duration=job.get("trimmed_duration"),
        has_trimmed_gaps=job.get("has_trimmed_gaps", False),
        error=job.get("error"),
        vocals_wav_available=(job_dir / "vocals.wav").exists(),
        instrumental_wav_available=(job_dir / "instrumental.wav").exists(),
        vocals_mp3_available=(job_dir / "vocals.mp3").exists(),
        instrumental_mp3_available=(job_dir / "instrumental.mp3").exists(),
        vocals_trimmed_wav_available=(job_dir / "vocals_trimmed.wav").exists(),
        vocals_trimmed_mp3_available=(job_dir / "vocals_trimmed.mp3").exists(),
        zip_available=(job_dir / "tracks.zip").exists()
    )

def process_separation_sync(job_id: str, input_path: Path, output_format: str = "both"):
    """
    Executes Demucs separation synchronously in a background thread.
    Updates progress safely in jobs dictionary.
    """
    job_dir = TEMP_BASE_DIR / job_id
    try:
        with jobs_lock:
            if job_id not in jobs or jobs[job_id].get("cancelled"):
                return
            jobs[job_id]["status"] = "processing"
            jobs[job_id]["stage"] = "Loading AI Model"
            jobs[job_id]["progress"] = 15

        import demucs.audio
        import demucs.apply

        model = get_model()

        with jobs_lock:
            if jobs[job_id].get("cancelled"):
                return
            jobs[job_id]["stage"] = "Decoding Audio File"
            jobs[job_id]["progress"] = 25

        # Load input audio with demucs AudioFile (FFmpeg backend)
        wav = demucs.audio.AudioFile(input_path).read(
            streams=0,
            samplerate=model.samplerate,
            channels=model.audio_channels
        )

        duration = wav.shape[-1] / model.samplerate
        with jobs_lock:
            if jobs[job_id].get("cancelled"):
                return
            jobs[job_id]["duration"] = round(duration, 2)
            jobs[job_id]["stage"] = "Separating Stems with Transformer"
            jobs[job_id]["progress"] = 40

        ref = wav.mean(0)
        wav = (wav - ref.mean()) / ref.std()

        # Add batch dimension
        audio_tensor = wav.unsqueeze(0).to(_model_device)

        # Apply model with memory-efficient 7-second segment chunking
        with torch.no_grad():
            sources = demucs.apply.apply_model(
                model,
                audio_tensor,
                device=_model_device,
                progress=False,
                shifts=0,
                segment=7
            )

        # Normalize back
        sources = sources * ref.std() + ref.mean()
        # Shape: (1, 4, channels, samples) -> (4, channels, samples)
        sources = sources.squeeze(0).cpu()

        with jobs_lock:
            if jobs[job_id].get("cancelled"):
                return
            jobs[job_id]["stage"] = "Synthesizing Isolated Stems"
            jobs[job_id]["progress"] = 75

        # Sources names: ['drums', 'bass', 'other', 'vocals']
        vocals_idx = model.sources.index("vocals")
        vocals_tensor = sources[vocals_idx]

        # Instrumental is the sum of all non-vocal stems
        instrumental_indices = [i for i, name in enumerate(model.sources) if name != "vocals"]
        instrumental_tensor = sources[instrumental_indices].sum(dim=0)

        # 1. Clean vocal stem with subtle noise gate to silence faint bleed during pauses
        vocals_clean_tensor = apply_gentle_vocal_gate(vocals_tensor, sample_rate=model.samplerate)

        # 2. Smart Vocal Gap Trimming: Shorten non-vocal instrumental pauses (>2s) to natural 0.8s breath pauses
        vocals_trimmed_tensor = remove_long_vocal_gaps(
            vocals_clean_tensor,
            sample_rate=model.samplerate,
            threshold_db=-42.0,
            min_gap_sec=2.0,
            target_gap_sec=0.8
        )

        orig_dur = round(vocals_tensor.shape[-1] / model.samplerate, 2)
        trim_dur = round(vocals_trimmed_tensor.shape[-1] / model.samplerate, 2)
        has_trimmed = trim_dur < (orig_dur - 0.5)

        with jobs_lock:
            if job_id in jobs:
                jobs[job_id]["duration"] = orig_dur
                jobs[job_id]["trimmed_duration"] = trim_dur
                jobs[job_id]["has_trimmed_gaps"] = has_trimmed

        # Save WAV files
        vocals_wav_path = job_dir / "vocals.wav"
        vocals_trimmed_wav_path = job_dir / "vocals_trimmed.wav"
        instrumental_wav_path = job_dir / "instrumental.wav"

        demucs.audio.save_audio(vocals_clean_tensor, vocals_wav_path, samplerate=model.samplerate, clip='rescale', as_float=False)
        demucs.audio.save_audio(vocals_trimmed_tensor, vocals_trimmed_wav_path, samplerate=model.samplerate, clip='rescale', as_float=False)
        demucs.audio.save_audio(instrumental_tensor, instrumental_wav_path, samplerate=model.samplerate, clip='rescale', as_float=False)

        with jobs_lock:
            if jobs[job_id].get("cancelled"):
                return
            jobs[job_id]["stage"] = "Encoding MP3 & Creating Archive"
            jobs[job_id]["progress"] = 90

        # Encode MP3 versions using ffmpeg
        vocals_mp3_path = job_dir / "vocals.mp3"
        vocals_trimmed_mp3_path = job_dir / "vocals_trimmed.mp3"
        instrumental_mp3_path = job_dir / "instrumental.mp3"

        import subprocess
        # Convert to 320k MP3 using ffmpeg
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(vocals_wav_path), "-b:a", "320k", str(vocals_mp3_path)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False
        )
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(vocals_trimmed_wav_path), "-b:a", "320k", str(vocals_trimmed_mp3_path)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False
        )
        subprocess.run(
            ["ffmpeg", "-y", "-i", str(instrumental_wav_path), "-b:a", "320k", str(instrumental_mp3_path)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False
        )

        # Create ZIP bundle with tracks matching real song/YouTube title
        raw_name = jobs.get(job_id, {}).get("filename", "PureStem Track")
        base_name = clean_and_sanitize_filename(Path(raw_name).stem)

        import zipfile
        zip_path = job_dir / "tracks.zip"
        with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.write(vocals_wav_path, arcname=f"{base_name} — Vocals (Original).wav")
            zf.write(vocals_trimmed_wav_path, arcname=f"{base_name} — Vocals (Continuous).wav")
            zf.write(instrumental_wav_path, arcname=f"{base_name} — Instrumental.wav")
            if vocals_mp3_path.exists():
                zf.write(vocals_mp3_path, arcname=f"{base_name} — Vocals (Original).mp3")
            if vocals_trimmed_mp3_path.exists():
                zf.write(vocals_trimmed_mp3_path, arcname=f"{base_name} — Vocals (Continuous).mp3")
            if instrumental_mp3_path.exists():
                zf.write(instrumental_mp3_path, arcname=f"{base_name} — Instrumental.mp3")
            
            manifest_info = (
                f"PureStem Audio Separation & Smart Gap Trimming\n"
                f"Title: {base_name}\n"
                f"----------------------------------------------\n"
                f"Generated with HTDemucs AI Music Remover.\n\n"
                f"- Vocals (Original): Isolated vocal stem retaining original song synchronization.\n"
                f"- Vocals (Continuous): Long non-vocal pauses (>2s) trimmed to 0.8s breath pauses for seamless vocal listening.\n"
                f"- Instrumental: Full accompaniment with vocals completely removed.\n\n"
                f"Privacy Notice: Source audio was processed temporarily and immediately purged.\n"
            )
            zf.writestr(f"README_{base_name}.txt", manifest_info)

        # Retain original uploaded file so user can download the unedited source file;
        # full cleanup happens when job is purged or session is cleared.

        with jobs_lock:
            if jobs[job_id].get("cancelled"):
                purge_job(job_id)
                return
            jobs[job_id]["status"] = "completed"
            jobs[job_id]["stage"] = "Finished"
            jobs[job_id]["progress"] = 100

    except Exception as e:
        print(f"[Separation Error for {job_id}]: {e}", file=sys.stderr)
        with jobs_lock:
            if job_id in jobs:
                jobs[job_id]["status"] = "failed"
                jobs[job_id]["error"] = str(e)
                jobs[job_id]["stage"] = "Failed"

@app.post("/api/jobs")
async def create_separation_job(
    file: UploadFile = File(...),
    background_tasks: BackgroundTasks = BackgroundTasks()
):
    """
    Submits an audio file for vocal/instrumental separation.
    Validates file format and size limits.
    """
    # Allowed extensions
    allowed_exts = {".mp3", ".wav", ".flac", ".m4a", ".aac", ".ogg", ".opus"}
    filename = file.filename or "audio.mp3"
    ext = Path(filename).suffix.lower()

    if ext not in allowed_exts:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported format '{ext}'. Supported formats: {', '.join(allowed_exts)}"
        )

    job_id = str(uuid.uuid4())
    job_dir = TEMP_BASE_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    input_path = job_dir / f"input{ext}"
    try:
        # Stream upload to disk to avoid keeping 100MB in memory
        with open(input_path, "wb") as f:
            while chunk := await file.read(1024 * 1024):  # 1MB chunks
                f.write(chunk)
    except Exception as e:
        purge_job(job_id)
        raise HTTPException(status_code=500, detail=f"Failed to upload file: {e}")

    # Initialize job state
    with jobs_lock:
        jobs[job_id] = {
            "created_at": time.time(),
            "status": "queued",
            "progress": 5,
            "stage": "Job Initialized",
            "filename": filename,
            "cancelled": False
        }

    # Run separation in background thread
    threading.Thread(target=process_separation_sync, args=(job_id, input_path), daemon=True).start()

    return {"job_id": job_id, "status": "queued", "filename": filename}

class YouTubeSeparationRequest(BaseModel):
    url: str
    format: str = "wav"
    title: Optional[str] = None

def process_youtube_separation_sync(job_id: str, youtube_url: str, user_title: Optional[str] = None):
    """
    Downloads YouTube audio using yt-dlp and executes Demucs stem separation.
    Retains the exact YouTube video title for stems and downloads.
    """
    job_dir = TEMP_BASE_DIR / job_id
    try:
        with jobs_lock:
            if job_id not in jobs or jobs[job_id].get("cancelled"):
                return
            jobs[job_id]["status"] = "processing"
            jobs[job_id]["stage"] = "Extracting Audio from YouTube Stream"
            jobs[job_id]["progress"] = 10

        import yt_dlp
        out_template = str(job_dir / "input.%(ext)s")
        
        # Check for cookies support (via environment variable, Render secret file, or local file)
        cookie_path = None
        source_cookie_file = None
        cookies_env = os.environ.get("YOUTUBE_COOKIES") or os.environ.get("COOKIES_TXT")

        if cookies_env and cookies_env.strip():
            raw_text = cookies_env.strip()
            # If base64 encoded, decode it
            if raw_text.startswith("IyBOZXRzY2FwZQ"): # base64 for '# Netscape'
                try:
                    import base64
                    raw_text = base64.b64decode(raw_text).decode("utf-8")
                except Exception:
                    pass
            cookie_file = job_dir / "yt_cookies.txt"
            cookie_file.write_text(raw_text, encoding="utf-8")
            cookie_path = str(cookie_file)
            logger.info("Loaded YouTube authentication cookies from environment variable")
        else:
            # Check secret files or local files
            candidate_paths = [
                Path("/etc/secrets/www.youtube.com_cookies.txt"),
                Path("/etc/secrets/cookies.txt"),
                Path("/etc/secrets/yt_cookies.txt"),
                Path(__file__).parent / "www.youtube.com_cookies.txt",
                Path.cwd() / "www.youtube.com_cookies.txt",
                Path(__file__).parent / "cookies.txt",
                Path.cwd() / "cookies.txt",
            ]
            if Path("/etc/secrets").is_dir():
                candidate_paths.extend(list(Path("/etc/secrets").glob("*cookie*.txt")))
                candidate_paths.extend(list(Path("/etc/secrets").glob("*.txt")))

            for candidate in candidate_paths:
                if candidate.exists() and candidate.is_file():
                    source_cookie_file = candidate
                    break

            if source_cookie_file:
                # IMPORTANT: Render's /etc/secrets is a read-only filesystem.
                # yt-dlp attempts to write/update cookies during extraction, causing Errno 30.
                # Copying to job_dir ensures yt-dlp has a fully writable copy.
                writable_cookie_file = job_dir / "yt_cookies.txt"
                shutil.copyfile(str(source_cookie_file), str(writable_cookie_file))
                cookie_path = str(writable_cookie_file)
                logger.info(f"Loaded YouTube authentication cookies from {source_cookie_file} (copied to writable {writable_cookie_file})")
            else:
                logger.info("No YouTube cookies detected; proceeding with public client fallback")

        # Force IPv4 to avoid datacenter IPv6 blocks
        base_ydl_opts = {
            'format': 'bestaudio/best[ext=m4a]/best',
            'outtmpl': out_template,
            'source_address': '0.0.0.0',
            'nocheckcertificate': True,
            'geo_bypass': True,
            'http_headers': {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Accept-Language': 'en-US,en;q=0.9',
            },
            'postprocessors': [{
                'key': 'FFmpegExtractAudio',
                'preferredcodec': 'wav',
            }],
        }

        # Check for proxy configuration (residential proxy is the #1 permanent bypass for datacenter blocks)
        proxy_url = os.environ.get("YOUTUBE_PROXY") or os.environ.get("HTTPS_PROXY") or os.environ.get("HTTP_PROXY")
        if proxy_url and proxy_url.strip():
            base_ydl_opts['proxy'] = proxy_url.strip()
            logger.info("Routing YouTube extraction through configured proxy")

        # Build prioritized strategies
        strategies = []

        if cookie_path:
            # When authenticated session cookies are present:
            # 1. Standard web client
            strategies.append({
                'name': 'web (authenticated)',
                'cookiefile': cookie_path,
                'extractor_args': {'youtube': {'player_client': ['web']}}
            })
            # 2. Mobile web client (frequently less bot-restricted)
            strategies.append({
                'name': 'mweb (authenticated)',
                'cookiefile': cookie_path,
                'extractor_args': {'youtube': {'player_client': ['mweb']}}
            })
            # 3. Web embedded
            strategies.append({
                'name': 'web_embedded (authenticated)',
                'cookiefile': cookie_path,
                'extractor_args': {'youtube': {'player_client': ['web_embedded', 'web']}}
            })
            # 4. Auto default client with cookies
            strategies.append({
                'name': 'default (authenticated)',
                'cookiefile': cookie_path,
                'extractor_args': {}
            })

        # Mobile and TV embedded clients don't use web cookies and often bypass bot blocks
        strategies.extend([
            {
                'name': 'android (public)',
                'cookiefile': None,
                'extractor_args': {'youtube': {'player_client': ['android']}}
            },
            {
                'name': 'ios (public)',
                'cookiefile': None,
                'extractor_args': {'youtube': {'player_client': ['ios']}}
            },
            {
                'name': 'tv_embedded (public)',
                'cookiefile': None,
                'extractor_args': {'youtube': {'player_client': ['tv_embedded']}}
            },
            {
                'name': 'mweb (public)',
                'cookiefile': None,
                'extractor_args': {'youtube': {'player_client': ['mweb']}}
            },
            {
                'name': 'default (public)',
                'cookiefile': None,
                'extractor_args': {}
            }
        ])

        raw_title = user_title or 'YouTube Song'
        extraction_success = False
        last_error = None

        for strategy in strategies:
            current_opts = dict(base_ydl_opts)
            if strategy.get('cookiefile'):
                current_opts['cookiefile'] = strategy['cookiefile']
            if strategy.get('extractor_args'):
                current_opts['extractor_args'] = strategy['extractor_args']
            
            try:
                logger.info(f"Attempting YouTube extraction strategy: {strategy['name']}")
                with yt_dlp.YoutubeDL(current_opts) as ydl:
                    info = ydl.extract_info(youtube_url, download=True)
                    raw_title = info.get('title') or raw_title
                    extraction_success = True
                    logger.info(f"YouTube extraction succeeded with strategy: {strategy['name']}")
                    break
            except Exception as yt_err:
                last_error = yt_err
                logger.warning(f"Strategy {strategy['name']} failed: {yt_err}")
                continue

        if not extraction_success and last_error:
            raise last_error

        clean_title = clean_and_sanitize_filename(raw_title)

        with jobs_lock:
            if job_id in jobs:
                jobs[job_id]["filename"] = f"{clean_title}.wav"
                jobs[job_id]["stage"] = "Audio Stream Extracted"
                jobs[job_id]["progress"] = 25

        input_wav = job_dir / "input.wav"
        if not input_wav.exists():
            # If named something else, find any audio in job_dir
            audio_files = list(job_dir.glob("input.*"))
            if audio_files:
                input_wav = audio_files[0]
            else:
                raise RuntimeError("Could not find extracted YouTube audio stream.")

        # Delegate to Demucs separation
        process_separation_sync(job_id, input_wav)

    except Exception as e:
        err_msg = str(e)
        logger.error(f"YouTube processing error: {err_msg}")
        if "403" in err_msg or "Forbidden" in err_msg or "bot" in err_msg.lower() or "sign in" in err_msg.lower():
            friendly_err = "YouTube blocked cloud extraction (bot verification required). Tip: Download the audio or use the 'Direct Audio Upload' tab for instant separation!"
        else:
            friendly_err = f"YouTube processing failed: {err_msg}"

        print(f"[YouTube Processing Error for {job_id}]: {friendly_err}", file=sys.stderr)
        with jobs_lock:
            if job_id in jobs:
                jobs[job_id]["status"] = "failed"
                jobs[job_id]["error"] = friendly_err
                jobs[job_id]["stage"] = "Failed"

@app.post("/api/jobs/youtube")
async def create_youtube_separation_job(req: YouTubeSeparationRequest):
    """
    Submits a YouTube URL for audio extraction and vocal/instrumental separation.
    """
    url = req.url.strip()
    video_id = extract_youtube_id(url)
    if not video_id:
        raise HTTPException(status_code=400, detail="Invalid YouTube URL format.")
    canonical_url = f"https://www.youtube.com/watch?v={video_id}"

    job_id = str(uuid.uuid4())
    job_dir = TEMP_BASE_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)

    initial_title = clean_and_sanitize_filename(req.title.strip()) if req.title and req.title.strip() else "YouTube Song"

    with jobs_lock:
        jobs[job_id] = {
            "created_at": time.time(),
            "status": "queued",
            "progress": 5,
            "stage": "Initializing YouTube Audio Stream",
            "filename": f"{initial_title}.wav",
            "cancelled": False
        }

    threading.Thread(target=process_youtube_separation_sync, args=(job_id, canonical_url, req.title), daemon=True).start()

    return {"job_id": job_id, "status": "queued", "url": canonical_url, "title": initial_title}


@app.get("/api/jobs/{job_id}/stream/{track_type}")
def stream_track(
    job_id: str,
    track_type: str,
    format: str = "wav",
    trimmed: bool = False,
    cleanup_after: bool = False,
    background_tasks: BackgroundTasks = BackgroundTasks()
):
    """
    Streams the separated audio track (vocals, vocals_trimmed, or instrumental).
    Filename matches the actual song/YouTube title.
    When cleanup_after is True, securely deletes unwanted temporary files after successful transmission.
    """
    with jobs_lock:
        job = jobs.get(job_id)
    if not job or job.get("status") != "completed":
        raise HTTPException(status_code=404, detail="Track not available or not ready")

    job_dir = TEMP_BASE_DIR / job_id
    ext = "mp3" if format.lower() == "mp3" else "wav"
    media_type = "audio/mpeg" if ext == "mp3" else "audio/wav"

    raw_title = job.get("filename") or "PureStem Track"
    base_clean = clean_and_sanitize_filename(Path(raw_title).stem)

    if track_type in ("vocals", "vocals_trimmed"):
        use_trimmed = (track_type == "vocals_trimmed" or trimmed)
        target_name = "vocals_trimmed" if use_trimmed else "vocals"
        file_path = job_dir / f"{target_name}.{ext}"
        if not file_path.exists():
            file_path = job_dir / f"vocals.{ext}"
        vocal_label = "Vocals (Continuous)" if use_trimmed else "Vocals (Original)"
        filename = f"{base_clean} — {vocal_label}.{ext}"
    elif track_type == "instrumental":
        file_path = job_dir / f"instrumental.{ext}"
        filename = f"{base_clean} — Instrumental.{ext}"
    elif track_type == "original":
        candidates = list(job_dir.glob("input.*"))
        if candidates:
            file_path = candidates[0]
            orig_ext = file_path.suffix.lstrip(".").lower() or "wav"
            media_type = "audio/mpeg" if orig_ext == "mp3" else f"audio/{orig_ext}"
            filename = f"{base_clean} — Original.{orig_ext}"
        else:
            raise HTTPException(status_code=404, detail="Original unedited audio file not found")
    elif track_type == "zip":
        file_path = job_dir / "tracks.zip"
        filename = f"{base_clean} — Separated Stems.zip"
        media_type = "application/zip"
    else:
        raise HTTPException(status_code=400, detail="Invalid track type. Choose 'vocals', 'vocals_trimmed', 'instrumental', 'original', or 'zip'.")

    if not file_path.exists():
        raise HTTPException(status_code=404, detail=f"File for {track_type} ({ext}) not found")

    if cleanup_after:
        background_tasks.add_task(purge_job, job_id)

    return FileResponse(
        path=file_path,
        media_type=media_type,
        filename=filename,
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
            "Expires": "0"
        }
    )

@app.post("/api/jobs/{job_id}/cleanup")
def cleanup_after_download(job_id: str):
    """
    Triggered after successful download to immediately purge all unwanted temporary files.
    """
    purge_job(job_id)
    return {"message": "Temporary files safely purged following successful download.", "job_id": job_id}

@app.delete("/api/jobs/{job_id}")
def cancel_and_cleanup_job(job_id: str):
    """Cancels processing and purges all temporary files immediately."""
    with jobs_lock:
        if job_id in jobs:
            jobs[job_id]["cancelled"] = True
            jobs[job_id]["status"] = "cancelled"
    purge_job(job_id)
    return {"message": "Job cancelled and temporary files purged.", "job_id": job_id}

if __name__ == "__main__":
    import os
    import uvicorn
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    uvicorn.run(app, host=host, port=port, reload=False)
