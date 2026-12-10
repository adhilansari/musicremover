#!/usr/bin/env python3
"""
PureStem Unified Local Launcher
Starts both the FastAPI/Demucs AI backend and the Angular dev frontend together,
streams prefixed logs, waits for health readiness, and shuts down cleanly on Ctrl+C.

Usage:
  python scripts/start_local.py
  python scripts/start_local.py --no-open
  python scripts/start_local.py --reload
  python scripts/start_local.py --check
"""

from __future__ import annotations

import argparse
import importlib.util
import os
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path
from typing import Dict, List, Optional

ROOT_DIR = Path(__file__).resolve().parent.parent


def _supports_color() -> bool:
    if os.environ.get("NO_COLOR"):
        return False
    return sys.stdout.isatty() or bool(os.environ.get("WT_SESSION"))


USE_COLOR = _supports_color()


def _c(code: str, text: str) -> str:
    if not USE_COLOR:
        return text
    return f"\033[{code}m{text}\033[0m"


def resolve_python_executable() -> str:
    """Prefer project virtual environment if present, otherwise current Python."""
    candidates = [
        ROOT_DIR / ".venv" / "Scripts" / "python.exe",
        ROOT_DIR / "venv" / "Scripts" / "python.exe",
        ROOT_DIR / ".venv" / "bin" / "python",
        ROOT_DIR / "venv" / "bin" / "python",
    ]
    for candidate in candidates:
        if candidate.exists():
            return str(candidate)
    return sys.executable


def is_port_in_use(host: str, port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.settimeout(0.4)
        return sock.connect_ex((host, port)) == 0


def check_python_modules(python_exe: str, modules: List[str]) -> List[str]:
    if os.path.abspath(python_exe) == os.path.abspath(sys.executable):
        return [m for m in modules if importlib.util.find_spec(m) is None]

    cmd = [
        python_exe,
        "-c",
        (
            "import importlib.util, sys; "
            f"missing=[m for m in {modules!r} if importlib.util.find_spec(m) is None]; "
            "print(','.join(missing)); sys.exit(1 if missing else 0)"
        ),
    ]
    res = subprocess.run(cmd, capture_output=True, text=True)
    if res.returncode == 0:
        return []
    return [m for m in res.stdout.strip().split(",") if m]


def run_preflight(
    python_exe: str,
    host: str,
    backend_port: int,
    frontend_port: int,
    start_backend: bool,
    start_frontend: bool,
) -> bool:
    print(_c("1;36", "\n=== PureStem Local Preflight ==="))
    ok = True

    if start_backend:
        required_py = ["fastapi", "uvicorn", "torch", "demucs", "yt_dlp"]
        missing_py = check_python_modules(python_exe, required_py)
        if missing_py:
            print(_c("31", f"[ERROR] Missing Python packages ({python_exe}): {', '.join(missing_py)}"))
            print(_c("33", f"        Run: \"{python_exe}\" -m pip install -r backend/requirements.txt"))
            ok = False
        else:
            print(_c("32", f"[OK] Python environment ready ({python_exe})"))

        ffmpeg_path = shutil.which("ffmpeg")
        if ffmpeg_path:
            print(_c("32", f"[OK] FFmpeg found: {ffmpeg_path}"))
        else:
            print(_c("33", "[WARN] ffmpeg not found in PATH — Demucs & YouTube audio conversion require FFmpeg."))

        js_found = [rt for rt in ("deno", "node") if shutil.which(rt)]
        if js_found:
            print(_c("32", f"[OK] JS runtime(s) for yt-dlp: {', '.join(js_found)}"))
        else:
            print(_c("33", "[WARN] Neither deno nor node found in PATH — some YouTube formats may fail."))

        if is_port_in_use(host, backend_port):
            print(_c("31", f"[ERROR] Port {backend_port} is already in use on {host}. Stop the existing process or pass --backend-port."))
            ok = False
        else:
            print(_c("32", f"[OK] Backend port {backend_port} is free"))

    if start_frontend:
        npm_bin = shutil.which("npm.cmd" if os.name == "nt" else "npm")
        npx_bin = shutil.which("npx.cmd" if os.name == "nt" else "npx")
        if not npm_bin or not npx_bin:
            print(_c("31", "[ERROR] Node.js / npm not found in PATH. Install Node.js 18+ to run the Angular frontend."))
            ok = False
        else:
            print(_c("32", f"[OK] npm found: {npm_bin}"))
            if not (ROOT_DIR / "node_modules").is_dir():
                print(_c("33", "[INFO] node_modules missing — running npm install..."))
                install_res = subprocess.run([npm_bin, "install"], cwd=str(ROOT_DIR))
                if install_res.returncode != 0:
                    print(_c("31", "[ERROR] npm install failed."))
                    ok = False
                else:
                    print(_c("32", "[OK] Frontend dependencies installed"))
            else:
                print(_c("32", "[OK] node_modules present"))

        if is_port_in_use(host, frontend_port):
            print(_c("31", f"[ERROR] Port {frontend_port} is already in use on {host}. Stop the existing process or pass --frontend-port."))
            ok = False
        else:
            print(_c("32", f"[OK] Frontend port {frontend_port} is free"))

    return ok


def stream_output(proc: subprocess.Popen, prefix: str, color_code: str, stop_event: threading.Event) -> None:
    if proc.stdout is None:
        return
    tag = _c(color_code, prefix)
    try:
        for line in iter(proc.stdout.readline, ""):
            if stop_event.is_set() and not line:
                break
            text = line.rstrip("\r\n")
            if text:
                print(f"{tag} {text}", flush=True)
    except Exception:
        pass


def wait_for_http(url: str, timeout_sec: float = 45.0, proc: Optional[subprocess.Popen] = None) -> bool:
    deadline = time.time() + timeout_sec
    while time.time() < deadline:
        if proc is not None and proc.poll() is not None:
            return False
        try:
            with urllib.request.urlopen(url, timeout=1.5) as resp:
                if resp.status < 500:
                    return True
        except (urllib.error.URLError, TimeoutError, OSError):
            pass
        time.sleep(0.6)
    return False


def terminate_process_tree(proc: subprocess.Popen, name: str) -> None:
    if proc.poll() is not None:
        return
    print(_c("33", f"[LAUNCHER] Stopping {name} (PID {proc.pid})..."), flush=True)
    try:
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                check=False,
            )
        else:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
            proc.wait(timeout=5)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass


def main() -> int:
    parser = argparse.ArgumentParser(description="Start PureStem AI backend and Angular frontend locally.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--backend-port", type=int, default=8000, help="FastAPI backend port (default: 8000)")
    parser.add_argument("--frontend-port", type=int, default=4200, help="Angular dev server port (default: 4200)")
    parser.add_argument("--reload", action="store_true", help="Enable uvicorn auto-reload for backend development")
    parser.add_argument("--no-open", action="store_true", help="Do not automatically open the browser")
    parser.add_argument("--backend-only", action="store_true", help="Start only the Python AI backend")
    parser.add_argument("--frontend-only", action="store_true", help="Start only the Angular frontend")
    parser.add_argument("--check", action="store_true", help="Run preflight checks and exit without starting servers")
    args = parser.parse_args()

    if args.backend_only and args.frontend_only:
        print(_c("31", "Cannot specify both --backend-only and --frontend-only."), file=sys.stderr)
        return 2

    start_backend = not args.frontend_only
    start_frontend = not args.backend_only
    python_exe = resolve_python_executable()

    if not run_preflight(
        python_exe=python_exe,
        host=args.host,
        backend_port=args.backend_port,
        frontend_port=args.frontend_port,
        start_backend=start_backend,
        start_frontend=start_frontend,
    ):
        return 1

    if args.check:
        print(_c("1;32", "\nPreflight passed! Ready to launch with `python scripts/start_local.py`."))
        return 0

    procs: Dict[str, subprocess.Popen] = {}
    stop_event = threading.Event()
    threads: List[threading.Thread] = []

    popen_kwargs: Dict[str, object] = {
        "cwd": str(ROOT_DIR),
        "stdout": subprocess.PIPE,
        "stderr": subprocess.STDOUT,
        "text": True,
        "encoding": "utf-8",
        "errors": "replace",
        "bufsize": 1,
    }
    if os.name == "nt":
        popen_kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        popen_kwargs["preexec_fn"] = os.setsid

    try:
        if start_backend:
            backend_cmd = [
                python_exe,
                "-m",
                "uvicorn",
                "backend.app:app",
                "--host",
                args.host,
                "--port",
                str(args.backend_port),
            ]
            if args.reload:
                backend_cmd.append("--reload")

            print(_c("36", f"\n[LAUNCHER] Starting AI Backend on http://{args.host}:{args.backend_port} ..."))
            backend_proc = subprocess.Popen(backend_cmd, **popen_kwargs)  # type: ignore[arg-type]
            procs["backend"] = backend_proc
            t = threading.Thread(target=stream_output, args=(backend_proc, "[BACKEND ]", "36", stop_event), daemon=True)
            t.start()
            threads.append(t)

        if start_frontend:
            npx_bin = shutil.which("npx.cmd" if os.name == "nt" else "npx") or "npx"
            frontend_cmd = [
                npx_bin,
                "ng",
                "serve",
                "--host",
                args.host,
                "--port",
                str(args.frontend_port),
            ]
            print(_c("35", f"[LAUNCHER] Starting Angular Frontend on http://{args.host}:{args.frontend_port} ..."))
            frontend_proc = subprocess.Popen(frontend_cmd, **popen_kwargs)  # type: ignore[arg-type]
            procs["frontend"] = frontend_proc
            t = threading.Thread(target=stream_output, args=(frontend_proc, "[FRONTEND]", "35", stop_event), daemon=True)
            t.start()
            threads.append(t)

        backend_ready = True
        frontend_ready = True

        if start_backend:
            backend_ready = wait_for_http(
                f"http://{args.host}:{args.backend_port}/api/health",
                timeout_sec=45.0,
                proc=procs["backend"],
            )
        if start_frontend:
            frontend_ready = wait_for_http(
                f"http://{args.host}:{args.frontend_port}",
                timeout_sec=90.0,
                proc=procs["frontend"],
            )

        if not backend_ready or not frontend_ready:
            print(_c("31", "\n[LAUNCHER] One or more services failed to become ready. Check logs above."))
            return 1

        print(_c("1;32", "\n=========================================="))
        print(_c("1;32", "  PureStem Local Environment Ready!"))
        print(_c("1;32", "=========================================="))
        if start_frontend:
            print(f"  App UI:       http://{args.host}:{args.frontend_port}")
        if start_backend:
            print(f"  API Health:   http://{args.host}:{args.backend_port}/api/health")
            print(f"  API Docs:     http://{args.host}:{args.backend_port}/docs")
        print("  Press Ctrl+C to stop all services.\n", flush=True)

        if start_frontend and not args.no_open:
            try:
                webbrowser.open(f"http://{args.host}:{args.frontend_port}")
            except Exception:
                pass

        # Monitor running processes
        while True:
            for name, proc in procs.items():
                code = proc.poll()
                if code is not None:
                    print(_c("31", f"\n[LAUNCHER] {name} exited unexpectedly with code {code}. Shutting down..."))
                    return code or 1
            time.sleep(0.5)

    except KeyboardInterrupt:
        print(_c("33", "\n[LAUNCHER] Shutdown requested (Ctrl+C). Cleaning up..."))
        return 0
    finally:
        stop_event.set()
        for name, proc in reversed(list(procs.items())):
            terminate_process_tree(proc, name)
        for t in threads:
            t.join(timeout=1.0)
        print(_c("32", "[LAUNCHER] All local services stopped cleanly."))


if __name__ == "__main__":
    raise SystemExit(main())
