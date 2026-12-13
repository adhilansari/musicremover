#!/usr/bin/env python3
"""
PureStem Portable Windows Desktop Packager
Builds a completely self-contained, 1-click portable folder & .zip archive
(with embedded Python, PyTorch, Demucs, HTDemucs weights, FFmpeg, Deno,
yt-dlp, compiled Angular UI, and native PureStem.exe launcher).

Anyone can unzip and double-click PureStem.exe on Windows without installing
Python, Node.js, or FFmpeg.

Usage:
  python scripts/build_desktop_bundle.py
  python scripts/build_desktop_bundle.py --skip-zip
  python scripts/build_desktop_bundle.py --cuda
"""

from __future__ import annotations

import argparse
import os
import shutil
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BUILD_CACHE = ROOT_DIR / "build_cache"
PYTHON_EMBED_VERSION = "3.11.9"
PYTHON_EMBED_URL = f"https://www.python.org/ftp/python/{PYTHON_EMBED_VERSION}/python-{PYTHON_EMBED_VERSION}-embed-amd64.zip"
GET_PIP_URL = "https://bootstrap.pypa.io/get-pip.py"

LAUNCHER_CS = r"""
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Threading;

namespace PureStemLauncher
{
    class Program
    {
        static int FindFreePort(int startPort)
        {
            for (int port = startPort; port < startPort + 50; port++)
            {
                try
                {
                    var listener = new TcpListener(IPAddress.Loopback, port);
                    listener.Start();
                    listener.Stop();
                    return port;
                }
                catch { }
            }
            return startPort;
        }

        static bool WaitForHealth(string url, Process proc, int timeoutSec)
        {
            var deadline = DateTime.UtcNow.AddSeconds(timeoutSec);
            while (DateTime.UtcNow < deadline)
            {
                if (proc.HasExited) return false;
                try
                {
                    var req = (HttpWebRequest)WebRequest.Create(url);
                    req.Timeout = 1500;
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    {
                        if ((int)resp.StatusCode < 500) return true;
                    }
                }
                catch { }
                Thread.Sleep(500);
            }
            return false;
        }

        static string FindAppBrowser()
        {
            string[] candidates = new string[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Google\Chrome\Application\chrome.exe")
            };
            foreach (var c in candidates)
            {
                if (File.Exists(c)) return c;
            }
            return null;
        }

        static void Main(string[] args)
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            string pythonExe = Path.Combine(baseDir, "python", "python.exe");
            string binDir = Path.Combine(baseDir, "bin");
            string scriptsDir = Path.Combine(baseDir, "python", "Scripts");
            string webDir = Path.Combine(baseDir, "web");
            string tmpDir = Path.Combine(baseDir, "tmp_jobs");
            string hfCache = Path.Combine(baseDir, "cache", "huggingface");
            string torchCache = Path.Combine(baseDir, "cache", "torch");

            if (!File.Exists(pythonExe))
            {
                Console.Error.WriteLine("Missing embedded Python at: " + pythonExe);
                Console.ReadKey();
                Environment.Exit(1);
            }

            Directory.CreateDirectory(tmpDir);
            int port = FindFreePort(8000);
            string baseUrl = "http://127.0.0.1:" + port;

            Console.Title = "PureStem AI Audio Engine";
            Console.WriteLine("==========================================");
            Console.WriteLine("  Starting PureStem Desktop (" + baseUrl + ")");
            Console.WriteLine("  Keep this window open while using PureStem.");
            Console.WriteLine("  Press Ctrl+C or close window to stop.");
            Console.WriteLine("==========================================");

            var psi = new ProcessStartInfo
            {
                FileName = pythonExe,
                Arguments = "-m uvicorn backend.app:app --host 127.0.0.1 --port " + port,
                WorkingDirectory = baseDir,
                UseShellExecute = false
            };

            string currentPath = Environment.GetEnvironmentVariable("PATH") ?? "";
            psi.EnvironmentVariables["PATH"] = binDir + ";" + Path.Combine(baseDir, "python") + ";" + scriptsDir + ";" + currentPath;
            psi.EnvironmentVariables["PYTHONNOUSERSITE"] = "1";
            psi.EnvironmentVariables["HF_HOME"] = hfCache;
            psi.EnvironmentVariables["TORCH_HOME"] = torchCache;
            psi.EnvironmentVariables["PURESTEM_STATIC_DIR"] = webDir;
            psi.EnvironmentVariables["PURESTEM_TEMP_DIR"] = tmpDir;

            Process backend = Process.Start(psi);
            Console.CancelKeyPress += (s, e) =>
            {
                e.Cancel = true;
                try { if (!backend.HasExited) backend.Kill(); } catch { }
            };

            try
            {
                if (!WaitForHealth(baseUrl + "/api/health", backend, 45))
                {
                    Console.Error.WriteLine("Backend failed to start. Check logs above.");
                    Console.ReadKey();
                    return;
                }

                Console.WriteLine("PureStem is ready! Launching app window...");
                string browser = FindAppBrowser();
                if (browser != null)
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = browser,
                        Arguments = "--app=" + baseUrl,
                        UseShellExecute = true
                    });
                }
                else
                {
                    Process.Start(new ProcessStartInfo { FileName = baseUrl, UseShellExecute = true });
                }

                backend.WaitForExit();
            }
            finally
            {
                try { if (backend != null && !backend.HasExited) backend.Kill(); } catch { }
            }
        }
    }
}
"""

PORTABLE_README = """PureStem Desktop (Portable — Windows x64)
=========================================

Listen to any song or YouTube track with ZERO background instruments — 100% locally.

How to Run (1-Click):
1. Extract this entire ZIP folder anywhere (for example Desktop or Documents).
2. Double-click PureStem.exe (or PureStem.bat).
3. A PureStem window opens automatically using your local CPU/GPU and internet connection.
   Keep the small black PureStem console window open while using the app; close it when done.
4. Optional: Double-click "Create Desktop Shortcut.bat" to add PureStem with its app icon
   directly onto your Windows Desktop.

System Support:
- Built for Windows 10 / Windows 11 (64-bit).
- macOS / Linux / Mobile users can use the PureStem Web App / PWA in any modern browser.

YouTube Link Support (Your Own Cookies):
- In most cases on your home internet, YouTube links work automatically without setup.
- If a video asks for sign-in / bot verification, do EITHER of the following:
  Option A (Browser file):
    1. Export your YouTube cookies using a browser extension ("Get cookies.txt LOCALLY")
       into a file named:  www.youtube.com_cookies.txt
    2. Place www.youtube.com_cookies.txt in THIS SAME FOLDER (next to PureStem.exe).
  Option B (Auto-read browser):
    Create a text file named  cookies_browser.txt  next to PureStem.exe containing one word:
    edge   (or firefox / brave / chrome)

Privacy:
- All processing happens 100% locally on your computer.
- Temporary audio files inside tmp_jobs are automatically deleted after completion/session clear.
"""


def download_cached(url: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        print(f"[CACHE] Using {dest.name}")
        return dest
    print(f"[DOWNLOAD] {url} -> {dest.name}")
    urllib.request.urlretrieve(url, str(dest))
    return dest


def build_desktop_frontend(target_web_dir: Path) -> None:
    print("\n[1/6] Building Angular desktop UI (same-origin)...")
    npx_bin = shutil.which("npx.cmd" if os.name == "nt" else "npx") or "npx"
    out_tmp = ROOT_DIR / "dist" / "_desktop_ng_out"
    if out_tmp.exists():
        shutil.rmtree(out_tmp)
    subprocess.run(
        [npx_bin, "ng", "build", "--configuration", "desktop", "--output-path", str(out_tmp)],
        cwd=str(ROOT_DIR),
        check=True,
    )
    browser_dir = out_tmp / "browser"
    src_dir = browser_dir if browser_dir.is_dir() else out_tmp
    if target_web_dir.exists():
        shutil.rmtree(target_web_dir)
    shutil.copytree(src_dir, target_web_dir)
    shutil.rmtree(out_tmp, ignore_errors=True)


def copy_backend_clean(target_backend_dir: Path) -> None:
    print("[2/6] Copying clean backend (no personal cookies or caches)...")
    target_backend_dir.mkdir(parents=True, exist_ok=True)
    for fname in ("app.py", "audio_utils.py", "youtube_extractor.py", "requirements.txt"):
        shutil.copy2(ROOT_DIR / "backend" / fname, target_backend_dir / fname)


def setup_embedded_python(python_dir: Path, backend_req: Path, use_cuda: bool) -> None:
    print("[3/6] Setting up isolated embedded Python runtime...")
    embed_zip = download_cached(PYTHON_EMBED_URL, BUILD_CACHE / f"python-{PYTHON_EMBED_VERSION}-embed-amd64.zip")
    get_pip = download_cached(GET_PIP_URL, BUILD_CACHE / "get-pip.py")

    if python_dir.exists():
        shutil.rmtree(python_dir)
    python_dir.mkdir(parents=True, exist_ok=True)

    with zipfile.ZipFile(embed_zip, "r") as zf:
        zf.extractall(python_dir)

    # Enable site-packages & parent directory imports in python311._pth
    pth_files = list(python_dir.glob("python*._pth"))
    for pth in pth_files:
        lines = pth.read_text(encoding="utf-8").splitlines()
        new_lines = [".."]
        for line in lines:
            if line.strip() == "#import site":
                new_lines.append("import site")
            elif line.strip() != "..":
                new_lines.append(line)
        if "import site" not in new_lines:
            new_lines.append("import site")
        pth.write_text("\n".join(new_lines) + "\n", encoding="utf-8")

    py_exe = str(python_dir / "python.exe")
    env = os.environ.copy()
    env["PYTHONNOUSERSITE"] = "1"

    subprocess.run([py_exe, str(get_pip), "--no-warn-script-location"], env=env, check=True)

    torch_args = [py_exe, "-m", "pip", "install", "--no-cache-dir", "torch", "torchaudio"]
    if not use_cuda:
        torch_args.extend(["--index-url", "https://download.pytorch.org/whl/cpu"])
    subprocess.run(torch_args, env=env, check=True)

    subprocess.run(
        [py_exe, "-m", "pip", "install", "--no-cache-dir", "-r", str(backend_req), "deno>=2.0.0"],
        env=env,
        check=True,
    )


def copy_ffmpeg_binaries(bin_dir: Path) -> None:
    print("[4/6] Bundling FFmpeg & FFprobe binaries...")
    bin_dir.mkdir(parents=True, exist_ok=True)
    ffmpeg_which = shutil.which("ffmpeg")
    if not ffmpeg_which:
        print("[WARN] ffmpeg not found in PATH — recipient will need ffmpeg in PATH or inside bin/.")
        return

    real_ffmpeg = Path(ffmpeg_which).resolve()
    shutil.copy2(real_ffmpeg, bin_dir / "ffmpeg.exe")
    real_ffprobe = real_ffmpeg.parent / "ffprobe.exe"
    if real_ffprobe.exists():
        shutil.copy2(real_ffprobe, bin_dir / "ffprobe.exe")
    else:
        ffprobe_which = shutil.which("ffprobe")
        if ffprobe_which:
            shutil.copy2(Path(ffprobe_which).resolve(), bin_dir / "ffprobe.exe")


def precache_demucs_model(bundle_dir: Path) -> None:
    print("[5/6] Pre-caching HTDemucs AI model weights...")
    py_exe = str(bundle_dir / "python" / "python.exe")
    env = os.environ.copy()
    env["PYTHONNOUSERSITE"] = "1"
    env["HF_HOME"] = str(bundle_dir / "cache" / "huggingface")
    env["TORCH_HOME"] = str(bundle_dir / "cache" / "torch")
    subprocess.run(
        [py_exe, "-c", "import demucs.pretrained; demucs.pretrained.get_model('htdemucs')"],
        cwd=str(bundle_dir),
        env=env,
        check=True,
    )


def compile_launchers(bundle_dir: Path) -> None:
    print("[6/6] Compiling PureStem.exe launcher (with app icon) and shortcut scripts...")
    cs_path = BUILD_CACHE / "PureStemLauncher.cs"
    cs_path.parent.mkdir(parents=True, exist_ok=True)
    cs_path.write_text(LAUNCHER_CS.strip() + "\n", encoding="utf-8")

    # Copy PureStem app icon into bundle root for shortcuts & EXE embedding
    src_ico = ROOT_DIR / "public" / "favicon.ico"
    bundle_ico = bundle_dir / "PureStem.ico"
    if src_ico.exists():
        shutil.copy2(src_ico, bundle_ico)

    csc = Path(r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe")
    exe_out = bundle_dir / "PureStem.exe"
    if csc.exists():
        csc_cmd = [str(csc), "/nologo", "/optimize+"]
        if bundle_ico.exists():
            csc_cmd.append(f"/win32icon:{bundle_ico}")
        csc_cmd.extend([f"/out:{exe_out}", str(cs_path)])
        subprocess.run(csc_cmd, check=True)
    else:
        print("[WARN] csc.exe not found; skipping PureStem.exe compilation (PureStem.bat still included).")

    shortcut_bat = (
        "@echo off\n"
        "setlocal\n"
        "set \"APP_DIR=%~dp0\"\n"
        "if \"%APP_DIR:~-1%\"==\"\\\" set \"APP_DIR=%APP_DIR:~0,-1%\"\n"
        "powershell -NoProfile -ExecutionPolicy Bypass -Command "
        "\"$ws = New-Object -ComObject WScript.Shell; "
        "$lnk = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\\PureStem.lnk'); "
        "$lnk.TargetPath = '%APP_DIR%\\PureStem.exe'; "
        "$lnk.WorkingDirectory = '%APP_DIR%'; "
        "$lnk.IconLocation = '%APP_DIR%\\PureStem.ico'; "
        "$lnk.Description = 'PureStem — Instrument-Free Vocal Player & Remover'; "
        "$lnk.Save()\"\n"
        "echo Desktop shortcut created with the PureStem icon!\n"
        "pause\n"
    )
    (bundle_dir / "Create Desktop Shortcut.bat").write_text(shortcut_bat, encoding="utf-8")

    bat_content = (
        "@echo off\n"
        "setlocal\n"
        "cd /d \"%~dp0\"\n"
        "set \"PATH=%~dp0bin;%~dp0python;%~dp0python\\Scripts;%PATH%\"\n"
        "set \"PYTHONNOUSERSITE=1\"\n"
        "set \"HF_HOME=%~dp0cache\\huggingface\"\n"
        "set \"TORCH_HOME=%~dp0cache\\torch\"\n"
        "set \"PURESTEM_STATIC_DIR=%~dp0web\"\n"
        "set \"PURESTEM_TEMP_DIR=%~dp0tmp_jobs\"\n"
        "start \"\" http://127.0.0.1:8000\n"
        "\"%~dp0python\\python.exe\" -m uvicorn backend.app:app --host 127.0.0.1 --port 8000\n"
        "pause\n"
    )
    (bundle_dir / "PureStem.bat").write_text(bat_content, encoding="utf-8")
    (bundle_dir / "README_PORTABLE.txt").write_text(PORTABLE_README.strip() + "\n", encoding="utf-8")
    (bundle_dir / "cookies_browser.txt.example").write_text(
        "# Rename to cookies_browser.txt and leave ONE browser name below if YouTube asks for login:\n# edge\n",
        encoding="utf-8",
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Build standalone portable PureStem Windows bundle (.zip + PureStem.exe).")
    parser.add_argument("--cuda", action="store_true", help="Bundle CUDA PyTorch instead of CPU PyTorch")
    parser.add_argument("--skip-zip", action="store_true", help="Skip creating the final .zip archive")
    parser.add_argument("--no-model-cache", action="store_true", help="Skip pre-downloading HTDemucs weights")
    parser.add_argument(
        "--reuse-runtime",
        action="store_true",
        help="Reuse existing python/bin/cache inside dist/PureStem-Portable and only refresh UI, backend, and EXE launcher",
    )
    args = parser.parse_args()

    if os.name != "nt":
        print("This portable bundle script targets Windows x64 (.exe + embedded Python).", file=sys.stderr)
        return 1

    bundle_dir = ROOT_DIR / "dist" / "PureStem-Portable"
    has_existing_runtime = (bundle_dir / "python" / "python.exe").exists() and (bundle_dir / "bin" / "ffmpeg.exe").exists()

    if args.reuse_runtime and has_existing_runtime:
        print("[FAST MODE] Reusing existing embedded Python, FFmpeg, and model cache...")
        build_desktop_frontend(bundle_dir / "web")
        copy_backend_clean(bundle_dir / "backend")
        if not args.no_model_cache and not (bundle_dir / "cache" / "huggingface").exists():
            precache_demucs_model(bundle_dir)
        compile_launchers(bundle_dir)
    else:
        if bundle_dir.exists():
            shutil.rmtree(bundle_dir)
        bundle_dir.mkdir(parents=True, exist_ok=True)

        build_desktop_frontend(bundle_dir / "web")
        copy_backend_clean(bundle_dir / "backend")
        setup_embedded_python(bundle_dir / "python", bundle_dir / "backend" / "requirements.txt", use_cuda=args.cuda)
        copy_ffmpeg_binaries(bundle_dir / "bin")
        if not args.no_model_cache:
            precache_demucs_model(bundle_dir)
        compile_launchers(bundle_dir)

    if not args.skip_zip:
        zip_base = ROOT_DIR / "dist" / "PureStem-Portable-win64"
        print(f"\nCreating {zip_base}.zip (this may take a minute)...")
        zip_path = shutil.make_archive(str(zip_base), "zip", root_dir=str(ROOT_DIR / "dist"), base_dir="PureStem-Portable")
        print(f"Created portable archive: {zip_path}")

    print(f"\nDone! Portable app folder ready at: {bundle_dir}")
    print("Share dist/PureStem-Portable-win64.zip -> recipient extracts and double-clicks PureStem.exe!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
