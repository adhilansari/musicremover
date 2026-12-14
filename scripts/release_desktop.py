#!/usr/bin/env python3
"""
PureStem GitHub Release Publisher
=================================
Publishes (or updates) a GitHub Release on `adhilansari/musicremover` and
streams `dist/PureStem-Portable-win64.zip` directly via GitHub's REST API
with real-time upload progress (no `gh` CLI required).

Token resolution order (never hardcode secrets in scripts):
  1. --token CLI argument
  2. GITHUB_TOKEN or GH_TOKEN environment variable
  3. Local git-ignored `.env.release` or `.env` file (GITHUB_TOKEN=...)
  4. Interactive secure prompt

Examples:
  # Set token in current PowerShell session and create release v1.0.0:
  $env:GITHUB_TOKEN = "your_token_here"
  python scripts/release_desktop.py --tag v1.0.0 --make-public

  # Rebuild Windows bundle first, then publish v1.0.1:
  python scripts/release_desktop.py --tag v1.0.1 --fast-build
"""

from __future__ import annotations

import argparse
import getpass
import hashlib
import http.client
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Optional

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_REPO = "adhilansari/musicremover"
DEFAULT_INSTALLER = ROOT_DIR / "dist" / "PureStem-Setup-win64.exe"
DEFAULT_ZIP = ROOT_DIR / "dist" / "PureStem-Portable-win64.zip"
API_BASE = "https://api.github.com"


def _read_token_from_env_files() -> Optional[str]:
    for fname in (".env.release", ".env"):
        p = ROOT_DIR / fname
        if not p.is_file():
            continue
        for raw_line in p.read_text(encoding="utf-8", errors="replace").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#"):
                continue
            if "=" in line:
                key, val = line.split("=", 1)
                clean_key = key.strip()
                if clean_key.startswith("export "):
                    clean_key = clean_key[7:].strip()
                if clean_key in ("GITHUB_TOKEN", "GH_TOKEN"):
                    cleaned = val.strip().strip('"').strip("'")
                    if cleaned:
                        return cleaned
            elif line.startswith(("github_pat_", "ghp_", "gho_")):
                return line.strip('"').strip("'")
    return None


def resolve_token(cli_token: Optional[str]) -> str:
    if cli_token and cli_token.strip():
        return cli_token.strip()
    for env_key in ("GITHUB_TOKEN", "GH_TOKEN"):
        val = (os.environ.get(env_key) or "").strip()
        if val:
            return val
    file_tok = _read_token_from_env_files()
    if file_tok:
        return file_tok
    if sys.stdin.isatty():
        entered = getpass.getpass("Enter GitHub Personal Access Token (hidden): ").strip()
        if entered:
            return entered
    raise RuntimeError(
        "Missing GitHub token. Set GITHUB_TOKEN in PowerShell ($env:GITHUB_TOKEN='...'), "
        "save GITHUB_TOKEN=... in git-ignored .env.release, or pass --token."
    )


def github_api(
    method: str,
    path: str,
    token: str,
    payload: Optional[dict[str, Any]] = None,
) -> tuple[int, Any]:
    url = f"{API_BASE}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "PureStem-Release-Publisher",
    }
    if data is not None:
        headers["Content-Type"] = "application/json"

    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            raw = resp.read()
            return resp.status, (json.loads(raw.decode("utf-8")) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            err_obj = json.loads(raw.decode("utf-8")) if raw else {"message": str(e)}
        except Exception:
            err_obj = {"message": raw.decode("utf-8", errors="replace")}
        return e.code, err_obj


def compute_sha256(file_path: Path) -> str:
    h = hashlib.sha256()
    with open(file_path, "rb") as f:
        while chunk := f.read(1024 * 1024):
            h.update(chunk)
    return h.hexdigest()


def build_release_notes(tag: str, asset_path: Path, sha256: str, custom_notes: Optional[str]) -> str:
    size_mb = asset_path.stat().st_size / (1024 * 1024)
    is_exe = asset_path.suffix.lower() == ".exe"
    lines = [
        f"## PureStem Desktop `{tag}` — Instrument-Free Voice Player (Windows x64)",
        "",
        "Listen to any song or YouTube track completely free of background instruments — 100% locally on Windows.",
        "",
        "### What's Inside",
        "- **One-Click Windows Setup (`PureStem-Setup-win64.exe`)** with Desktop & Start Menu shortcuts and clean Uninstaller",
        "- **Native Desktop Window (WebView2)** — zero black terminal windows, auto-stops local AI engine when closed",
        "- **Meta HTDemucs AI** isolated vocals + **Breath-Flow Vocal Mode** (smooth 0.8s pauses)",
        "- **Studio Light Theme** default with Dark Mode toggle & persistent Offline Device Library",
        "- Embedded Python 3.11, PyTorch, pre-cached HTDemucs weights, FFmpeg, Deno & latest `yt-dlp`",
        "",
        "### Quick Start (Windows 10 / 11 — 64-bit)",
    ]
    if is_exe:
        lines.extend([
            f"1. Download **`{asset_path.name}`** (`{size_mb:.1f} MB`)",
            "2. Double-click **`PureStem-Setup-win64.exe`** and follow the 1-click setup wizard",
            "3. Launch **PureStem** from your Desktop or Start Menu",
        ])
    else:
        lines.extend([
            f"1. Download **`{asset_path.name}`** (`{size_mb:.1f} MB`)",
            "2. Extract the entire ZIP folder anywhere",
            "3. Double-click **`PureStem.exe`**",
        ])
    lines.extend([
        "",
        "> **macOS / Linux / Mobile users:** Install PureStem directly from your browser at [purestem.infivva.com](https://purestem.infivva.com/).",
        "",
        f"**SHA-256 (`{asset_path.name}`):** `{sha256}`",
    ])
    if custom_notes:
        lines.extend(["", "### Release Highlights", custom_notes.strip()])
    return "\n".join(lines)


def stream_upload_asset(upload_url_template: str, zip_path: Path, token: str) -> dict[str, Any]:
    base_upload = upload_url_template.split("{", 1)[0]
    parsed = urllib.parse.urlparse(base_upload)
    query = urllib.parse.urlencode({"name": zip_path.name})
    full_path = f"{parsed.path}?{query}"

    total_bytes = zip_path.stat().st_size
    chunk_size = 1024 * 1024  # 1 MB streaming chunks

    content_type = "application/vnd.microsoft.portable-executable" if zip_path.suffix.lower() == ".exe" else "application/zip"
    conn = http.client.HTTPSConnection(parsed.netloc, timeout=600)
    conn.putrequest("POST", full_path)
    conn.putheader("Authorization", f"Bearer {token}")
    conn.putheader("Accept", "application/vnd.github+json")
    conn.putheader("X-GitHub-Api-Version", "2022-11-28")
    conn.putheader("User-Agent", "PureStem-Release-Publisher")
    conn.putheader("Content-Type", content_type)
    conn.putheader("Content-Length", str(total_bytes))
    conn.endheaders()

    sent = 0
    started = time.time()
    last_print = 0.0

    with open(zip_path, "rb") as f:
        while chunk := f.read(chunk_size):
            conn.send(chunk)
            sent += len(chunk)
            now = time.time()
            if now - last_print >= 0.4 or sent == total_bytes:
                pct = (sent / max(total_bytes, 1)) * 100.0
                elapsed = max(now - started, 0.01)
                speed_mb = (sent / (1024 * 1024)) / elapsed
                print(
                    f"\r[UPLOAD] {sent / (1024 * 1024):.1f} / {total_bytes / (1024 * 1024):.1f} MB "
                    f"({pct:.1f}% • {speed_mb:.2f} MB/s)",
                    end="",
                    flush=True,
                )
                last_print = now

    print()
    resp = conn.getresponse()
    body = resp.read().decode("utf-8", errors="replace")
    conn.close()

    if resp.status not in (200, 201):
        raise RuntimeError(f"Asset upload failed (HTTP {resp.status}): {body}")
    return json.loads(body)


def main() -> int:
    parser = argparse.ArgumentParser(description="Create/update a PureStem GitHub Release and upload PureStem-Setup-win64.exe.")
    parser.add_argument("--tag", required=True, help="Release tag name (e.g. v1.0.0, v1.0.1)")
    parser.add_argument("--repo", default=DEFAULT_REPO, help=f"GitHub owner/repo (default: {DEFAULT_REPO})")
    parser.add_argument("--asset", "--zip", dest="zip_path", default=str(DEFAULT_INSTALLER), help="Path to installer .exe or .zip asset to upload")
    parser.add_argument("--title", help="Custom release title (defaults to PureStem Desktop <tag> (Windows x64))")
    parser.add_argument("--notes", help="Extra release highlights markdown")
    parser.add_argument("--token", help="GitHub Personal Access Token (prefer GITHUB_TOKEN env or .env.release)")
    parser.add_argument("--make-public", action="store_true", help="Make the GitHub repository public if it is currently private")
    parser.add_argument("--build", action="store_true", help="Run full `python scripts/build_desktop_bundle.py` before releasing")
    parser.add_argument("--fast-build", action="store_true", help="Run `python scripts/build_desktop_bundle.py --reuse-runtime` before releasing")
    parser.add_argument("--target-commitish", default="main", help="Branch or commit SHA to tag if tag does not exist (default: main)")
    args = parser.parse_args()

    if args.build and args.fast_build:
        print("Choose either --build or --fast-build, not both.", file=sys.stderr)
        return 1

    if args.build or args.fast_build:
        cmd = [sys.executable, str(ROOT_DIR / "scripts" / "build_desktop_bundle.py")]
        if args.fast_build:
            cmd.append("--reuse-runtime")
        print(f"[BUILD] Running {' '.join(cmd)} ...")
        subprocess.run(cmd, cwd=str(ROOT_DIR), check=True)

    zip_path = Path(args.zip_path).resolve()
    if not zip_path.is_file() and zip_path == DEFAULT_INSTALLER and DEFAULT_ZIP.is_file():
        zip_path = DEFAULT_ZIP
    if not zip_path.is_file():
        print(f"Release asset not found: {zip_path}", file=sys.stderr)
        print("Build it first with: npm run package:desktop:fast", file=sys.stderr)
        return 1

    token = resolve_token(args.token)
    owner_repo = args.repo.strip("/")

    print(f"[1/4] Checking repository {owner_repo}...")
    status, repo_info = github_api("GET", f"/repos/{owner_repo}", token)
    if status != 200:
        print(f"Failed to access repository {owner_repo} (HTTP {status}): {repo_info}", file=sys.stderr)
        return 1

    if repo_info.get("private"):
        if args.make_public:
            print(f"[VISIBILITY] Switching {owner_repo} to public so release downloads work for everyone...")
            p_status, p_resp = github_api("PATCH", f"/repos/{owner_repo}", token, {"private": False})
            if p_status != 200:
                print(f"Could not make repository public (HTTP {p_status}): {p_resp}", file=sys.stderr)
                return 1
        else:
            print(
                f"[WARN] Repository {owner_repo} is PRIVATE. Public download URLs will 404 unless you pass --make-public "
                "or change visibility in GitHub Settings.",
                file=sys.stderr,
            )

    print(f"[2/4] Computing SHA-256 checksum for {zip_path.name}...")
    sha256 = compute_sha256(zip_path)
    title = args.title or f"PureStem Desktop {args.tag} (Windows x64)"
    notes = build_release_notes(args.tag, zip_path, sha256, args.notes)

    print(f"[3/4] Creating or updating GitHub Release {args.tag}...")
    rel_status, rel_data = github_api("GET", f"/repos/{owner_repo}/releases/tags/{args.tag}", token)
    if rel_status == 404:
        c_status, c_data = github_api(
            "POST",
            f"/repos/{owner_repo}/releases",
            token,
            {
                "tag_name": args.tag,
                "target_commitish": args.target_commitish,
                "name": title,
                "body": notes,
                "draft": False,
                "prerelease": False,
            },
        )
        if c_status not in (200, 201):
            print(f"Failed to create release (HTTP {c_status}): {c_data}", file=sys.stderr)
            if c_status == 403:
                print(
                    "\n[HOW TO FIX HTTP 403] Your token is missing permission to create releases.\n"
                    "  • If using a Fine-grained PAT (github_pat_...): edit the token at GitHub → Settings →\n"
                    "    Developer settings → Fine-grained tokens → Repository access: adhilansari/musicremover →\n"
                    "    Repository permissions → Contents: Read and write.\n"
                    "  • Or create a Classic PAT (ghp_...) with the `repo` checkbox checked.",
                    file=sys.stderr,
                )
            return 1
        release = c_data
    elif rel_status == 200:
        u_status, u_data = github_api(
            "PATCH",
            f"/repos/{owner_repo}/releases/{rel_data['id']}",
            token,
            {"name": title, "body": notes, "draft": False, "prerelease": False},
        )
        if u_status != 200:
            print(f"Failed to update existing release (HTTP {u_status}): {u_data}", file=sys.stderr)
            return 1
        release = u_data
        # Remove old asset with same name so upload replaces it cleanly
        for asset in release.get("assets", []):
            if asset.get("name") == zip_path.name:
                print(f"[CLEANUP] Removing previous asset {zip_path.name} (id={asset['id']})...")
                d_status, _ = github_api("DELETE", f"/repos/{owner_repo}/releases/assets/{asset['id']}", token)
                if d_status not in (200, 204):
                    print(f"[WARN] Could not delete existing asset (HTTP {d_status})", file=sys.stderr)
    else:
        print(f"Failed to check release tag {args.tag} (HTTP {rel_status}): {rel_data}", file=sys.stderr)
        return 1

    print(f"[4/4] Uploading {zip_path.name} to GitHub Releases...")
    asset_resp = stream_upload_asset(release["upload_url"], zip_path, token)

    print("\n========================================================")
    print("  Release Published Successfully!")
    print("========================================================")
    print(f"  Release Page : {release.get('html_url')}")
    print(f"  Asset URL    : {asset_resp.get('browser_download_url')}")
    print(f"  Latest URL   : https://github.com/{owner_repo}/releases/latest/download/{zip_path.name}")
    print("========================================================")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print("\nAborted.", file=sys.stderr)
        raise SystemExit(130)
    except Exception as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        raise SystemExit(1)
