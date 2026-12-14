#!/usr/bin/env python3
"""
PureStem Windows Desktop Packager & Installer Builder
Builds a completely self-contained Windows Desktop application & 1-click Installer
(`dist/PureStem-Setup-win64.exe`), bundling embedded Python, PyTorch, Demucs,
HTDemucs weights, FFmpeg, Deno, yt-dlp, compiled Angular UI, Edge WebView2
bindings, and native GUI `PureStem.exe` (zero console/terminal window).

Usage:
  python scripts/build_desktop_bundle.py
  python scripts/build_desktop_bundle.py --reuse-runtime
  python scripts/build_desktop_bundle.py --reuse-runtime --with-zip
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
from typing import Optional

ROOT_DIR = Path(__file__).resolve().parent.parent
BUILD_CACHE = ROOT_DIR / "build_cache"
PYTHON_EMBED_VERSION = "3.11.9"
PYTHON_EMBED_URL = f"https://www.python.org/ftp/python/{PYTHON_EMBED_VERSION}/python-{PYTHON_EMBED_VERSION}-embed-amd64.zip"
GET_PIP_URL = "https://bootstrap.pypa.io/get-pip.py"
WEBVIEW2_NUGET_URL = "https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2"

DESKTOP_README = """PureStem Desktop (Windows x64)
==============================

Listen to any song or YouTube track with ZERO background instruments — 100% locally.

How to Run:
- Launch PureStem from your Desktop icon or Windows Start Menu (or run PureStem.exe).
- PureStem opens directly in a native desktop window with zero terminal clutter.
- Closing the PureStem window automatically shuts down the local AI audio engine.

YouTube Link Support (Your Own Cookies):
- In most cases on your home internet, YouTube links work automatically without setup.
- If a video asks for sign-in / bot verification, do EITHER of the following:
  Option A (Cookies file):
    1. Export your YouTube cookies using a browser extension ("Get cookies.txt LOCALLY")
       into a file named:  www.youtube.com_cookies.txt
    2. Place www.youtube.com_cookies.txt in:
       %LocalAppData%\\PureStem\\   (or next to PureStem.exe)
  Option B (Auto-read browser):
    Create a text file named  cookies_browser.txt  in %LocalAppData%\\PureStem\\
    containing one word:  edge   (or firefox / brave / chrome)

Privacy & Storage:
- All processing happens 100% locally on your computer.
- Temporary audio jobs inside %LocalAppData%\\PureStem\\tmp_jobs are deleted automatically.
- Engine logs are saved at %LocalAppData%\\PureStem\\logs\\backend.log.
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
    print("\n[1/7] Building Angular desktop UI (same-origin)...")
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
    print("[2/7] Copying clean backend (no personal cookies or caches)...")
    target_backend_dir.mkdir(parents=True, exist_ok=True)
    for fname in ("app.py", "audio_utils.py", "youtube_extractor.py", "requirements.txt"):
        shutil.copy2(ROOT_DIR / "backend" / fname, target_backend_dir / fname)


def setup_embedded_python(python_dir: Path, backend_req: Path, use_cuda: bool) -> None:
    print("[3/7] Setting up isolated embedded Python runtime...")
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
    print("[4/7] Bundling FFmpeg & FFprobe binaries...")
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
    print("[5/7] Pre-caching HTDemucs AI model weights...")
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


def setup_webview2_runtime(bundle_dir: Path) -> tuple[Path, Path]:
    print("[6/7] Bundling Edge WebView2 managed & native x64 assemblies...")
    nupkg = download_cached(WEBVIEW2_NUGET_URL, BUILD_CACHE / "webview2.nupkg")
    targets = {
        "lib/net462/Microsoft.Web.WebView2.Core.dll": bundle_dir / "Microsoft.Web.WebView2.Core.dll",
        "lib/net462/Microsoft.Web.WebView2.WinForms.dll": bundle_dir / "Microsoft.Web.WebView2.WinForms.dll",
        "runtimes/win-x64/native/WebView2Loader.dll": bundle_dir / "WebView2Loader.dll",
    }
    with zipfile.ZipFile(nupkg, "r") as zf:
        for arc_name, dest in targets.items():
            dest.write_bytes(zf.read(arc_name))
    return targets["lib/net462/Microsoft.Web.WebView2.Core.dll"], targets["lib/net462/Microsoft.Web.WebView2.WinForms.dll"]


def compile_launchers(bundle_dir: Path) -> None:
    core_dll, winforms_dll = setup_webview2_runtime(bundle_dir)
    print("[7/7] Compiling native GUI PureStem.exe (zero-console WebView2 desktop app)...")

    cs_path = ROOT_DIR / "scripts" / "PureStemLauncher.cs"
    if not cs_path.is_file():
        raise FileNotFoundError(f"Missing launcher source: {cs_path}")

    src_ico = ROOT_DIR / "public" / "favicon.ico"
    bundle_ico = bundle_dir / "PureStem.ico"
    if src_ico.exists():
        shutil.copy2(src_ico, bundle_ico)

    csc = Path(r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe")
    exe_out = bundle_dir / "PureStem.exe"
    if not csc.exists():
        raise RuntimeError(f".NET Framework csc.exe compiler not found at {csc}")

    csc_cmd = [
        str(csc),
        "/nologo",
        "/target:winexe",
        "/platform:x64",
        "/optimize+",
        "/r:System.dll",
        "/r:System.Drawing.dll",
        "/r:System.Windows.Forms.dll",
        f"/r:{core_dll}",
        f"/r:{winforms_dll}",
    ]
    if bundle_ico.exists():
        csc_cmd.append(f"/win32icon:{bundle_ico}")
    csc_cmd.extend([f"/out:{exe_out}", str(cs_path)])
    subprocess.run(csc_cmd, check=True)

    # Remove legacy batch launchers if reusing an existing directory
    for obsolete in ("PureStem.bat", "Create Desktop Shortcut.bat", "README_PORTABLE.txt"):
        obs_path = bundle_dir / obsolete
        if obs_path.exists():
            obs_path.unlink()

    (bundle_dir / "README_DESKTOP.txt").write_text(DESKTOP_README.strip() + "\n", encoding="utf-8")
    (bundle_dir / "cookies_browser.txt.example").write_text(
        "# Copy to %LocalAppData%\\PureStem\\cookies_browser.txt and leave ONE browser name if YouTube asks for login:\n# edge\n",
        encoding="utf-8",
    )


def find_iscc() -> Optional[Path]:
    which_iscc = shutil.which("ISCC") or shutil.which("iscc")
    if which_iscc:
        return Path(which_iscc)
    candidates = [
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Inno Setup 6" / "ISCC.exe",
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Inno Setup 6" / "ISCC.exe",
        Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "Inno Setup 6" / "ISCC.exe",
    ]
    return next((p for p in candidates if p.is_file()), None)


def build_windows_installer(bundle_dir: Path, version: str) -> Optional[Path]:
    iscc = find_iscc()
    if iscc is None:
        print(
            "[WARN] Inno Setup 6 (ISCC.exe) not found; skipping PureStem-Setup-win64.exe.\n"
            "       Install via: winget install -e --id JRSoftware.InnoSetup",
            file=sys.stderr,
        )
        return None

    iss_path = ROOT_DIR / "scripts" / "PureStem.iss"
    if not iss_path.is_file():
        raise FileNotFoundError(f"Missing Inno Setup script: {iss_path}")

    out_dir = ROOT_DIR / "dist"
    out_dir.mkdir(parents=True, exist_ok=True)
    print(f"\nBuilding Windows Setup Installer (PureStem-Setup-win64.exe v{version})...")
    subprocess.run(
        [
            str(iscc),
            f"/DMyAppVersion={version}",
            f"/DSourceDir={bundle_dir}",
            f"/DOutputDir={out_dir}",
            str(iss_path),
        ],
        cwd=str(ROOT_DIR),
        check=True,
    )
    installer_path = out_dir / "PureStem-Setup-win64.exe"
    if installer_path.is_file():
        size_mb = installer_path.stat().st_size / (1024 * 1024)
        print(f"Created Windows installer: {installer_path} ({size_mb:.1f} MB)")
        return installer_path
    return None


def main() -> int:
    parser = argparse.ArgumentParser(description="Build standalone PureStem Windows Desktop App & Setup Installer.")
    parser.add_argument("--version", default="1.0.0", help="Application version for the Windows installer (default: 1.0.0)")
    parser.add_argument("--cuda", action="store_true", help="Bundle CUDA PyTorch instead of CPU PyTorch")
    parser.add_argument("--skip-installer", action="store_true", help="Skip building PureStem-Setup-win64.exe")
    parser.add_argument("--with-zip", action="store_true", help="Also package PureStem-Portable-win64.zip alongside the installer")
    parser.add_argument("--skip-zip", action="store_true", help="Deprecated alias (ZIP is now off unless --with-zip is passed)")
    parser.add_argument("--no-model-cache", action="store_true", help="Skip pre-downloading HTDemucs weights")
    parser.add_argument(
        "--reuse-runtime",
        action="store_true",
        help="Reuse existing python/bin/cache inside dist/PureStem-Portable and only refresh UI, backend, and EXE launcher",
    )
    args = parser.parse_args()

    if os.name != "nt":
        print("This desktop bundle script targets Windows x64 (.exe + embedded Python).", file=sys.stderr)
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

    installer_path = None
    if not args.skip_installer:
        installer_path = build_windows_installer(bundle_dir, args.version)

    if args.with_zip and not args.skip_zip:
        zip_base = ROOT_DIR / "dist" / "PureStem-Portable-win64"
        print(f"\nCreating {zip_base}.zip (this may take a minute)...")
        zip_path = shutil.make_archive(str(zip_base), "zip", root_dir=str(ROOT_DIR / "dist"), base_dir="PureStem-Portable")
        print(f"Created portable archive: {zip_path}")

    print(f"\nDone! Desktop app folder ready at: {bundle_dir}")
    if installer_path:
        print(f"Installer ready at: {installer_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
