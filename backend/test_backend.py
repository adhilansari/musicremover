"""
Unit and integration tests for PureStem FastAPI Backend using Python unittest.
Verifies health check, audio validation, Demucs stem separation, file downloads, and zero-persistence cleanup.
"""

import io
import time
import unittest
import math
import wave
import struct
import tempfile
from pathlib import Path
from fastapi.testclient import TestClient
from backend.app import app, TEMP_BASE_DIR
from backend.youtube_extractor import (
    _build_strategies,
    format_youtube_error,
    resolve_cookie_file,
)

client = TestClient(app)

def generate_mock_wav(duration_seconds: float = 1.0, sample_rate: int = 44100) -> io.BytesIO:
    """Generates a small valid stereo 16-bit PCM WAV in memory."""
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as wav:
        wav.setnchannels(2)
        wav.setsampwidth(2)
        wav.setframerate(sample_rate)
        
        num_frames = int(duration_seconds * sample_rate)
        for i in range(num_frames):
            val = int(32767 * 0.4 * math.sin(2 * math.pi * 440 * i / sample_rate))
            wav.writeframes(struct.pack('<hh', val, val))
            
    buf.seek(0)
    return buf

class TestBackend(unittest.TestCase):

    def test_health_endpoint(self):
        res = client.get("/api/health")
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertEqual(data["status"], "ready")
        self.assertIn("engine", data)
        self.assertIn("privacy", data)
        self.assertIn("youtube", data)
        self.assertIn("yt_dlp_version", data["youtube"])

    def test_youtube_error_classification_and_strategies(self):
        from unittest.mock import patch
        from backend.youtube_extractor import detect_pot_provider

        err = format_youtube_error([
            ("android_vr (public)", "ERROR: [youtube] ETqXUBFZpkE: Failed to extract any player response")
        ])
        self.assertIn("datacenter IP", err)
        self.assertIn("Direct Audio Upload", err)
        self.assertIn("android_vr (public)", err)

        strategies = _build_strategies(cookie_path=None, pot_extractor_args={}, chrome_impersonate=None)
        client_names = [s["name"] for s in strategies]
        self.assertIn("android_vr (public)", client_names)
        self.assertNotIn("tv_embedded (public)", client_names)

        with tempfile.TemporaryDirectory() as tmp:
            server_dir = Path(tmp) / "server"
            (server_dir / "src").mkdir(parents=True)
            (server_dir / "src" / "generate_once.ts").write_text("// stub", encoding="utf-8")
            with patch.dict("os.environ", {"BGUTIL_SERVER_HOME": str(server_dir)}, clear=False):
                pot = detect_pot_provider(js_runtimes={"deno": {"path": "deno"}})
                self.assertEqual(pot["mode"], "script-deno")
                self.assertIn("youtubepot-bgutilscript", pot["extractor_args"])
                self.assertEqual(pot["extractor_args"]["youtubepot-bgutilscript"]["server_home"], [str(server_dir)])

    def test_fast_fail_on_consecutive_public_ip_blocks(self):
        from unittest.mock import patch
        from backend.youtube_extractor import download_youtube_audio

        calls = []

        class FailingYDL:
            def __init__(self, opts):
                self.opts = opts

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def extract_info(self, url, download=True):
                calls.append(self.opts.get("extractor_args", {}))
                raise RuntimeError("ERROR: [youtube] ETqXUBFZpkE: Failed to extract any player response")

        with tempfile.TemporaryDirectory() as tmp:
            job_dir = Path(tmp)
            with patch("pathlib.Path.cwd", return_value=job_dir), \
                 patch("backend.youtube_extractor.resolve_cookie_file", return_value=None), \
                 patch("yt_dlp.YoutubeDL", FailingYDL):
                with self.assertRaises(RuntimeError) as ctx:
                    download_youtube_audio("https://www.youtube.com/watch?v=ETqXUBFZpkE", job_dir, base_dir=job_dir)
                self.assertIn("datacenter IP", str(ctx.exception))
                self.assertEqual(len(calls), 3)

    def test_low_memory_chunked_separation_helpers(self):
        import os
        from unittest.mock import patch
        from backend.app import _process_chunked_low_memory, get_model

        with tempfile.TemporaryDirectory() as tmp:
            job_dir = Path(tmp)
            wav_path = job_dir / "input.wav"
            wav_path.write_bytes(generate_mock_wav(duration_seconds=3.0).getvalue())
            model = get_model()
            orig_dur, trim_dur, has_trimmed = _process_chunked_low_memory(
                job_id="test-chunked",
                model=model,
                input_path=wav_path,
                job_dir=job_dir,
                total_duration=3.0,
                segment_sec=4,
            )
            self.assertAlmostEqual(orig_dur, 3.0, delta=0.1)
            self.assertTrue((job_dir / "vocals.wav").exists())
            self.assertTrue((job_dir / "vocals_trimmed.wav").exists())
            self.assertTrue((job_dir / "instrumental.wav").exists())
            self.assertGreater((job_dir / "vocals.wav").stat().st_size, 10000)

    def test_resolve_cookies_browser_from_file(self):
        from backend.youtube_extractor import resolve_cookies_browser
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            (base / "cookies_browser.txt").write_text("# comment\nedge\n", encoding="utf-8")
            self.assertEqual(resolve_cookies_browser(base_dir=base), ("edge",))

    def test_normalize_cookie_text_base64_and_spaces(self):
        import base64
        from backend.youtube_extractor import _normalize_cookie_text, _has_valid_cookie_lines

        # Base64 with BOM and '# HTTP Cookie File' (not '# Netscape')
        raw = "\ufeff# HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tSID\tabc123\n"
        b64 = base64.b64encode(raw.encode("utf-8")).decode("ascii")
        decoded = _normalize_cookie_text(b64)
        self.assertTrue(_has_valid_cookie_lines(decoded))

        # Space-separated 7-column paste fallback
        spaced = ".youtube.com TRUE / TRUE 1831487618 HSID testval"
        norm_spaced = _normalize_cookie_text(spaced)
        self.assertTrue(_has_valid_cookie_lines(norm_spaced))
        self.assertIn("\t", norm_spaced)

    def test_resolve_cookie_file_ignores_empty_and_copies_valid(self):
        import os
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp:
            job_dir = Path(tmp)
            old_env = os.environ.get("YOUTUBE_COOKIES")
            try:
                with patch("pathlib.Path.cwd", return_value=job_dir):
                    os.environ["YOUTUBE_COOKIES"] = "# Netscape HTTP Cookie File\n# empty only"
                    self.assertIsNone(resolve_cookie_file(job_dir, base_dir=job_dir))

                    os.environ["YOUTUBE_COOKIES"] = "# Netscape HTTP Cookie File\n.youtube.com\tTRUE\t/\tTRUE\t0\tVISITOR_INFO1_LIVE\tabc123"
                    resolved = resolve_cookie_file(job_dir, base_dir=job_dir)
                    self.assertIsNotNone(resolved)
                    self.assertTrue(Path(resolved).exists())
            finally:
                if old_env is None:
                    os.environ.pop("YOUTUBE_COOKIES", None)
                else:
                    os.environ["YOUTUBE_COOKIES"] = old_env

    def test_reject_unsupported_format(self):
        fake_file = io.BytesIO(b"fake image data")
        res = client.post("/api/jobs", files={"file": ("photo.jpg", fake_file, "image/jpeg")})
        self.assertEqual(res.status_code, 400)
        self.assertIn("Unsupported format", res.json()["detail"])

    def test_separation_workflow_and_cleanup(self):
        wav_buf = generate_mock_wav(duration_seconds=1.0)
        
        # 1. Submit job
        res = client.post("/api/jobs", files={"file": ("synth_test.wav", wav_buf, "audio/wav")})
        self.assertEqual(res.status_code, 200)
        job_id = res.json()["job_id"]
        self.assertIsNotNone(job_id)

        # 2. Poll until finished (or timeout)
        max_wait = 60
        start = time.time()
        completed = False
        
        while time.time() - start < max_wait:
            status_res = client.get(f"/api/jobs/{job_id}")
            self.assertEqual(status_res.status_code, 200)
            job_data = status_res.json()
            if job_data["status"] == "completed":
                completed = True
                break
            elif job_data["status"] == "failed":
                self.fail(f"Job failed: {job_data.get('error')}")
            time.sleep(0.5)

        self.assertTrue(completed, "Audio separation did not complete within timeout")

        # 3. Stream / Download tracks
        vocals_res = client.get(f"/api/jobs/{job_id}/stream/vocals?format=wav")
        self.assertEqual(vocals_res.status_code, 200)
        self.assertEqual(vocals_res.headers["content-type"], "audio/wav")
        self.assertGreater(len(vocals_res.content), 1000)
        self.assertIn("no-store", vocals_res.headers["cache-control"])

        vocals_trimmed_res = client.get(f"/api/jobs/{job_id}/stream/vocals_trimmed?format=wav")
        self.assertEqual(vocals_trimmed_res.status_code, 200)
        self.assertEqual(vocals_trimmed_res.headers["content-type"], "audio/wav")

        inst_res = client.get(f"/api/jobs/{job_id}/stream/instrumental?format=wav")
        self.assertEqual(inst_res.status_code, 200)
        self.assertEqual(inst_res.headers["content-type"], "audio/wav")

        orig_res = client.get(f"/api/jobs/{job_id}/stream/original")
        self.assertEqual(orig_res.status_code, 200)
        self.assertEqual(orig_res.headers["content-type"], "audio/wav")
        self.assertGreater(len(orig_res.content), 1000)

        zip_res = client.get(f"/api/jobs/{job_id}/stream/zip")
        self.assertEqual(zip_res.status_code, 200)
        self.assertEqual(zip_res.headers["content-type"], "application/zip")

        # 4. Cleanup & Purge
        del_res = client.delete(f"/api/jobs/{job_id}")
        self.assertEqual(del_res.status_code, 200)

        # Verify files are completely purged from disk
        job_dir = TEMP_BASE_DIR / job_id
        self.assertFalse(job_dir.exists(), f"Temporary directory {job_dir} was not purged!")

if __name__ == "__main__":
    unittest.main()
