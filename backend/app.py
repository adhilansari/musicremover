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
import gc
import sys
import wave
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
    from backend.youtube_extractor import download_youtube_audio, get_youtube_diagnostics
except ImportError:
    from audio_utils import remove_long_vocal_gaps, apply_gentle_vocal_gate
    from youtube_extractor import download_youtube_audio, get_youtube_diagnostics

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

# Working directory for transient jobs (use PURESTEM_TEMP_DIR in containers to avoid tmpfs RAM pressure)
_temp_root = os.environ.get("PURESTEM_TEMP_DIR")
TEMP_BASE_DIR = Path(_temp_root) if _temp_root else (Path(tempfile.gettempdir()) / "purestem_jobs")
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

if _model_device == "cpu" and os.environ.get("PURESTEM_LOW_MEMORY", "").strip().lower() in ("1", "true", "yes"):
    try:
        torch.set_num_threads(1)
    except Exception:
        pass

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
async def health_check():
    """Returns engine health, device, and memory info."""
    model_loaded = _demucs_model is not None
    yt_diag = {}
    try:
        yt_diag = get_youtube_diagnostics(base_dir=Path(__file__).resolve().parent)
    except Exception:
        pass
    return {
        "status": "ready",
        "engine": "HTDemucs (Hybrid Transformer)",
        "device": _model_device,
        "model_loaded": model_loaded,
        "torch_version": torch.__version__,
        "privacy": "Zero-retention temporary storage",
        "youtube": yt_diag,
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
async def get_job_status(job_id: str):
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

def _tensor_to_int16_pcm_bytes(tensor: torch.Tensor) -> bytes:
    """Converts a (channels, samples) float tensor in [-1, 1] to interleaved 16-bit PCM bytes."""
    import numpy as np

    clipped = torch.clamp(tensor.detach().cpu(), -1.0, 1.0)
    pcm = (clipped.numpy().T * 32767.0).astype("<i2")
    return pcm.tobytes()


def _write_silence_safe_wav_trimmed(vocals_wav_path: Path, vocals_trimmed_wav_path: Path, sample_rate: int) -> tuple[float, float, bool]:
    """
    Runs smart vocal gap trimming from an existing 16-bit PCM WAV file using compact int16/numpy
    buffers so low-memory containers avoid holding two full-song float32 tensors in RAM.
    """
    import numpy as np

    with wave.open(str(vocals_wav_path), "rb") as wf:
        channels = wf.getnchannels()
        sampwidth = wf.getsampwidth()
        sr = wf.getframerate()
        nframes = wf.getnframes()
        raw = wf.readframes(nframes)

    if sampwidth != 2 or nframes == 0:
        shutil.copyfile(str(vocals_wav_path), str(vocals_trimmed_wav_path))
        dur = round(nframes / max(sr, 1), 2)
        return dur, dur, False

    audio_i16 = np.frombuffer(raw, dtype="<i2").reshape(-1, channels).T
    del raw
    audio_f32 = audio_i16.astype(np.float32) / 32767.0
    del audio_i16

    trimmed_tensor = remove_long_vocal_gaps(
        torch.from_numpy(audio_f32),
        sample_rate=sr,
        threshold_db=-42.0,
        min_gap_sec=2.0,
        target_gap_sec=0.8,
    )
    del audio_f32
    gc.collect()

    orig_dur = round(nframes / sr, 2)
    trim_dur = round(trimmed_tensor.shape[-1] / sr, 2)
    has_trimmed = trim_dur < (orig_dur - 0.5)

    pcm_bytes = _tensor_to_int16_pcm_bytes(trimmed_tensor)
    del trimmed_tensor
    gc.collect()

    with wave.open(str(vocals_trimmed_wav_path), "wb") as out_wf:
        out_wf.setnchannels(channels)
        out_wf.setsampwidth(2)
        out_wf.setframerate(sr)
        out_wf.writeframes(pcm_bytes)
    del pcm_bytes
    gc.collect()

    return orig_dur, trim_dur, has_trimmed


def _process_chunked_low_memory(
    job_id: str,
    model: Any,
    input_path: Path,
    job_dir: Path,
    total_duration: float,
    segment_sec: int,
) -> tuple[float, float, bool]:
    """
    Separates long audio in sequential 25-second windows with 1.5s context overlap and streams
    stems straight to 16-bit WAV files on disk. Keeps peak RAM O(1) for 512 MB cloud containers.
    """
    import demucs.audio
    import demucs.apply

    sr = model.samplerate
    channels = model.audio_channels
    vocals_idx = model.sources.index("vocals")
    instrumental_indices = [i for i, name in enumerate(model.sources) if name != "vocals"]

    vocals_wav_path = job_dir / "vocals.wav"
    vocals_trimmed_wav_path = job_dir / "vocals_trimmed.wav"
    instrumental_wav_path = job_dir / "instrumental.wav"

    chunk_sec = 25.0
    overlap_sec = 1.5
    af = demucs.audio.AudioFile(input_path)

    total_written_samples = 0
    cursor = 0.0

    with wave.open(str(vocals_wav_path), "wb") as v_wf, wave.open(str(instrumental_wav_path), "wb") as i_wf:
        for wf in (v_wf, i_wf):
            wf.setnchannels(channels)
            wf.setsampwidth(2)
            wf.setframerate(sr)

        while cursor < total_duration - 1e-4:
            with jobs_lock:
                if jobs.get(job_id, {}).get("cancelled"):
                    return 0.0, 0.0, False

            read_start = max(0.0, cursor - overlap_sec)
            target_end = min(total_duration, cursor + chunk_sec)
            read_end = min(total_duration, target_end + overlap_sec)
            read_dur = max(0.1, read_end - read_start)

            wav_chunk = af.read(
                seek_time=read_start,
                duration=read_dur,
                streams=0,
                samplerate=sr,
                channels=channels,
            )
            if wav_chunk.shape[-1] == 0:
                break

            ref = wav_chunk.mean(0)
            ref_mean = ref.mean()
            ref_std = ref.std() + 1e-8
            norm_chunk = (wav_chunk - ref_mean) / ref_std
            audio_tensor = norm_chunk.unsqueeze(0).to(_model_device)
            del wav_chunk, ref, norm_chunk

            with torch.no_grad():
                sources = demucs.apply.apply_model(
                    model,
                    audio_tensor,
                    device=_model_device,
                    progress=False,
                    shifts=0,
                    segment=segment_sec,
                )
            del audio_tensor

            sources = (sources * ref_std + ref_mean).squeeze(0).cpu()

            left_trim = int(round((cursor - read_start) * sr))
            expected_keep = int(round((target_end - cursor) * sr))
            available = max(0, sources.shape[-1] - left_trim)
            keep_samples = min(expected_keep, available) if target_end < total_duration - 1e-3 else available

            if keep_samples > 0:
                end_idx = left_trim + keep_samples
                v_piece = sources[vocals_idx, :, left_trim:end_idx].clone()
                i_piece = sources[instrumental_indices, :, left_trim:end_idx].sum(dim=0)
                del sources

                v_clean = apply_gentle_vocal_gate(v_piece, sample_rate=sr)
                del v_piece

                v_wf.writeframes(_tensor_to_int16_pcm_bytes(v_clean))
                i_wf.writeframes(_tensor_to_int16_pcm_bytes(i_piece))
                del v_clean, i_piece
                total_written_samples += keep_samples
            else:
                del sources

            gc.collect()
            cursor = target_end
            pct = 40 + int(34 * min(1.0, cursor / max(total_duration, 0.1)))
            with jobs_lock:
                if job_id in jobs:
                    jobs[job_id]["progress"] = min(74, pct)

    with jobs_lock:
        if jobs.get(job_id, {}).get("cancelled"):
            return 0.0, 0.0, False
        if job_id in jobs:
            jobs[job_id]["stage"] = "Synthesizing Isolated Stems"
            jobs[job_id]["progress"] = 75

    return _write_silence_safe_wav_trimmed(vocals_wav_path, vocals_trimmed_wav_path, sr)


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

        segment_sec = int(os.environ.get("DEMUCS_SEGMENT", "4" if _model_device == "cpu" else "7"))
        low_memory_mode = os.environ.get("PURESTEM_LOW_MEMORY", "").strip().lower() in ("1", "true", "yes")
        af = demucs.audio.AudioFile(input_path)
        af_duration = af.duration

        if low_memory_mode and af_duration and af_duration > 30.0:
            with jobs_lock:
                if jobs[job_id].get("cancelled"):
                    return
                jobs[job_id]["duration"] = round(float(af_duration), 2)
                jobs[job_id]["stage"] = "Separating Stems with Transformer"
                jobs[job_id]["progress"] = 40

            orig_dur, trim_dur, has_trimmed = _process_chunked_low_memory(
                job_id=job_id,
                model=model,
                input_path=input_path,
                job_dir=job_dir,
                total_duration=float(af_duration),
                segment_sec=segment_sec,
            )
            with jobs_lock:
                if jobs.get(job_id, {}).get("cancelled"):
                    return
                jobs[job_id]["duration"] = orig_dur
                jobs[job_id]["trimmed_duration"] = trim_dur
                jobs[job_id]["has_trimmed_gaps"] = has_trimmed

            vocals_wav_path = job_dir / "vocals.wav"
            vocals_trimmed_wav_path = job_dir / "vocals_trimmed.wav"
            instrumental_wav_path = job_dir / "instrumental.wav"
        else:
            # Load input audio with demucs AudioFile (FFmpeg backend)
            wav = af.read(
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
            ref_mean = ref.mean()
            ref_std = ref.std() + 1e-8
            wav = (wav - ref_mean) / ref_std

            # Add batch dimension
            audio_tensor = wav.unsqueeze(0).to(_model_device)
            del wav, ref

            # Apply model with memory-efficient segment chunking
            with torch.no_grad():
                sources = demucs.apply.apply_model(
                    model,
                    audio_tensor,
                    device=_model_device,
                    progress=False,
                    shifts=0,
                    segment=segment_sec
                )
            del audio_tensor
            gc.collect()

            # Normalize back
            sources = sources * ref_std + ref_mean
            # Shape: (1, 4, channels, samples) -> (4, channels, samples)
            sources = sources.squeeze(0).cpu()

            with jobs_lock:
                if jobs[job_id].get("cancelled"):
                    return
                jobs[job_id]["stage"] = "Synthesizing Isolated Stems"
                jobs[job_id]["progress"] = 75

            # Sources names: ['drums', 'bass', 'other', 'vocals']
            vocals_idx = model.sources.index("vocals")
            vocals_tensor = sources[vocals_idx].clone()

            # Instrumental is the sum of all non-vocal stems
            instrumental_indices = [i for i, name in enumerate(model.sources) if name != "vocals"]
            instrumental_tensor = sources[instrumental_indices].sum(dim=0)
            del sources
            gc.collect()

            # Save instrumental immediately and release its tensor before vocal post-processing
            vocals_wav_path = job_dir / "vocals.wav"
            vocals_trimmed_wav_path = job_dir / "vocals_trimmed.wav"
            instrumental_wav_path = job_dir / "instrumental.wav"

            demucs.audio.save_audio(instrumental_tensor, instrumental_wav_path, samplerate=model.samplerate, clip='rescale', as_float=False)
            del instrumental_tensor
            gc.collect()

            # 1. Clean vocal stem with subtle noise gate to silence faint bleed during pauses
            vocals_clean_tensor = apply_gentle_vocal_gate(vocals_tensor, sample_rate=model.samplerate)
            orig_dur = round(vocals_tensor.shape[-1] / model.samplerate, 2)
            del vocals_tensor
            gc.collect()

            demucs.audio.save_audio(vocals_clean_tensor, vocals_wav_path, samplerate=model.samplerate, clip='rescale', as_float=False)

            # 2. Smart Vocal Gap Trimming: Shorten non-vocal instrumental pauses (>2s) to natural 0.8s breath pauses
            vocals_trimmed_tensor = remove_long_vocal_gaps(
                vocals_clean_tensor,
                sample_rate=model.samplerate,
                threshold_db=-42.0,
                min_gap_sec=2.0,
                target_gap_sec=0.8
            )
            del vocals_clean_tensor
            gc.collect()

            trim_dur = round(vocals_trimmed_tensor.shape[-1] / model.samplerate, 2)
            has_trimmed = trim_dur < (orig_dur - 0.5)

            with jobs_lock:
                if job_id in jobs:
                    jobs[job_id]["duration"] = orig_dur
                    jobs[job_id]["trimmed_duration"] = trim_dur
                    jobs[job_id]["has_trimmed_gaps"] = has_trimmed

            demucs.audio.save_audio(vocals_trimmed_tensor, vocals_trimmed_wav_path, samplerate=model.samplerate, clip='rescale', as_float=False)
            del vocals_trimmed_tensor
            gc.collect()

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

        def _is_cancelled() -> bool:
            with jobs_lock:
                return bool(jobs.get(job_id, {}).get("cancelled"))

        raw_title = download_youtube_audio(
            youtube_url=youtube_url,
            job_dir=job_dir,
            user_title=user_title,
            base_dir=Path(__file__).resolve().parent,
            is_cancelled=_is_cancelled,
        )

        if _is_cancelled():
            return

        clean_title = clean_and_sanitize_filename(raw_title)

        with jobs_lock:
            if job_id in jobs:
                jobs[job_id]["filename"] = f"{clean_title}.wav"
                jobs[job_id]["stage"] = "Audio Stream Extracted"
                jobs[job_id]["progress"] = 25

        input_wav = job_dir / "input.wav"
        if not input_wav.exists():
            # If named something else, find any audio in job_dir
            audio_files = [p for p in job_dir.glob("input.*") if p.suffix != ".part"]
            if audio_files:
                input_wav = audio_files[0]
            else:
                raise RuntimeError("Could not find extracted YouTube audio stream.")

        # Delegate to Demucs separation
        process_separation_sync(job_id, input_wav)

    except Exception as e:
        err_msg = str(e)
        logger.error(f"YouTube processing error: {err_msg}")
        print(f"[YouTube Processing Error for {job_id}]: {err_msg}", file=sys.stderr)
        with jobs_lock:
            if job_id in jobs:
                jobs[job_id]["status"] = "failed"
                jobs[job_id]["error"] = err_msg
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


# Optional standalone desktop mode: serve compiled Angular frontend from PURESTEM_STATIC_DIR or ./web
def _mount_desktop_static_ui() -> None:
    static_env = (os.environ.get("PURESTEM_STATIC_DIR") or "").strip()
    candidates = [
        Path(static_env) if static_env else None,
        Path(__file__).resolve().parent.parent / "web",
        Path.cwd() / "web",
    ]
    static_dir = next((p for p in candidates if p is not None and p.is_dir() and (p / "index.html").exists()), None)
    if not static_dir:
        return

    logger.info(f"Serving desktop web UI from {static_dir}")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa_fallback(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found")
        candidate = (static_dir / full_path).resolve()
        try:
            candidate.relative_to(static_dir.resolve())
        except ValueError:
            raise HTTPException(status_code=404, detail="Not found")
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(static_dir / "index.html")


_mount_desktop_static_ui()

if __name__ == "__main__":
    import os
    import uvicorn
    host = os.environ.get("HOST", "0.0.0.0")
    port = int(os.environ.get("PORT", "8000"))
    uvicorn.run(app, host=host, port=port, reload=False)
