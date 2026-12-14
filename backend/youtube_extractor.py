"""
YouTube audio extraction helper for PureStem.

Handles:
- Automatic JS runtime discovery (Deno, Node.js, Bun, QuickJS) + EJS solver support
- Automatic Proof-of-Origin (PO) Token provider wiring (bgutil HTTP or script mode)
- Safe cookie loading (writable copy, base64 env support, rotated-cookie resilience)
- Multi-client extraction strategies without corrupting client-specific User-Agents
- Clear error classification when cloud/datacenter IPs are blocked by YouTube
"""

from __future__ import annotations

import base64
import importlib.util
import logging
import os
import re
import shutil
import sys
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("purestem")


def detect_js_runtimes() -> Dict[str, Dict[str, Any]]:
    """Detects available external JS runtimes for yt-dlp EJS challenge solving."""
    runtimes: Dict[str, Dict[str, Any]] = {}

    for runtime in ("deno", "node", "bun", "quickjs"):
        found = shutil.which(runtime)
        if found:
            runtimes[runtime] = {"path": found}

    # Check if the PyPI 'deno' package installed a binary outside PATH
    if "deno" not in runtimes:
        try:
            import deno as deno_pkg  # type: ignore

            deno_bin = getattr(deno_pkg, "find_deno_bin", lambda: None)()
            if deno_bin and Path(deno_bin).exists():
                runtimes["deno"] = {"path": str(deno_bin)}
        except Exception:
            exe_name = "deno.exe" if os.name == "nt" else "deno"
            for candidate in (
                Path(sys.executable).parent / exe_name,
                Path(sys.executable).parent / "Scripts" / exe_name,
            ):
                if candidate.exists():
                    runtimes["deno"] = {"path": str(candidate)}
                    break

    return runtimes


def detect_pot_provider(js_runtimes: Optional[Dict[str, Dict[str, Any]]] = None) -> Dict[str, Any]:
    """
    Detects configured Proof-of-Origin (PO) Token provider for yt-dlp.
    Supports:
    1. External HTTP bgutil provider via POT_PROVIDER_URL (e.g. http://127.0.0.1:4416)
    2. Local bgutil script provider via BGUTIL_SERVER_HOME or /opt/bgutil-ytdlp-pot-provider/server
    """
    pot_url = (os.environ.get("POT_PROVIDER_URL") or "").strip()
    if pot_url:
        return {
            "mode": "http",
            "detail": pot_url,
            "extractor_args": {
                "youtubepot-bgutilhttp": {"base_url": [pot_url]}
            },
        }

    runtimes = js_runtimes if js_runtimes is not None else detect_js_runtimes()
    candidate_homes: List[Path] = []
    env_home = (os.environ.get("BGUTIL_SERVER_HOME") or "").strip()
    if env_home:
        candidate_homes.append(Path(env_home))
    candidate_homes.extend([
        Path("/opt/bgutil-ytdlp-pot-provider/server"),
        Path("/tmp/bgutil-ytdlp-pot-provider/server"),
        Path(__file__).resolve().parent / "bgutil-ytdlp-pot-provider" / "server",
    ])

    for server_home in candidate_homes:
        if not server_home.is_dir():
            continue
        if "deno" in runtimes and (server_home / "src" / "generate_once.ts").exists():
            return {
                "mode": "script-deno",
                "detail": str(server_home),
                "extractor_args": {
                    "youtubepot-bgutilscript": {"server_home": [str(server_home)]}
                },
            }
        if "node" in runtimes and (server_home / "build" / "generate_once.js").exists():
            return {
                "mode": "script-node",
                "detail": str(server_home),
                "extractor_args": {
                    "youtubepot-bgutilscript": {"server_home": [str(server_home)]}
                },
            }

    return {"mode": "none", "detail": None, "extractor_args": {}}


def _normalize_cookie_text(raw_text: str) -> str:
    """
    Decodes base64 cookie payloads (even without '# Netscape' prefix or with BOM/whitespace)
    and normalizes 7-column space-separated lines into tab-separated Netscape format.
    """
    text = raw_text.strip().lstrip("\ufeff")
    if not text:
        return ""

    # If it looks like base64 (no tabs and reasonably long), try decoding
    if "\t" not in text and len(text) >= 40:
        compact = re.sub(r"\s+", "", text)
        try:
            decoded = base64.b64decode(compact, validate=True).decode("utf-8", errors="ignore").lstrip("\ufeff")
            if "\t" in decoded or "youtube.com" in decoded or "# Netscape" in decoded or "# HTTP" in decoded:
                text = decoded
        except Exception:
            pass

    # Normalize space-separated Netscape lines (7 whitespace columns) if tabs were stripped
    normalized_lines: List[str] = []
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            normalized_lines.append(line)
            continue
        if "\t" in line:
            normalized_lines.append(line)
        else:
            parts = stripped.split(None, 6)
            if len(parts) == 7 and parts[1].upper() in ("TRUE", "FALSE") and parts[3].upper() in ("TRUE", "FALSE"):
                normalized_lines.append("\t".join(parts))
            else:
                normalized_lines.append(line)
    return "\n".join(normalized_lines)


def _has_valid_cookie_lines(text: str) -> bool:
    """Checks that a Netscape cookie file has at least one real cookie row."""
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if "\t" in stripped:
            return True
    return False


def _get_cookie_search_dirs(base_dir: Optional[Path] = None) -> List[Path]:
    """Returns directories to check for user-supplied cookie files."""
    dirs: List[Path] = []
    data_dir_env = (os.environ.get("PURESTEM_DATA_DIR") or "").strip()
    if data_dir_env:
        dirs.append(Path(data_dir_env))
    base = base_dir or Path(__file__).resolve().parent
    dirs.extend([base, base.parent, Path.cwd()])
    # Deduplicate while preserving order
    seen: set[str] = set()
    unique: List[Path] = []
    for d in dirs:
        key = str(d)
        if key not in seen:
            seen.add(key)
            unique.append(d)
    return unique


def resolve_cookie_file(job_dir: Path, base_dir: Optional[Path] = None) -> Optional[str]:
    """
    Resolves YouTube cookies from environment variables, secret mounts, or local files.
    Copies to a writable job_dir file so yt-dlp never fails with Errno 30 on read-only mounts.
    """
    cookies_env = os.environ.get("YOUTUBE_COOKIES") or os.environ.get("COOKIES_TXT")

    if cookies_env and cookies_env.strip():
        raw_text = _normalize_cookie_text(cookies_env)
        if _has_valid_cookie_lines(raw_text):
            cookie_file = job_dir / "yt_cookies.txt"
            cookie_file.write_text(raw_text, encoding="utf-8")
            logger.info("Loaded YouTube authentication cookies from environment variable")
            return str(cookie_file)
        logger.warning("YOUTUBE_COOKIES environment variable did not contain valid Netscape cookie rows; ignoring")

    candidate_paths: List[Path] = [
        Path("/etc/secrets/www.youtube.com_cookies.txt"),
        Path("/etc/secrets/cookies.txt"),
        Path("/etc/secrets/yt_cookies.txt"),
    ]
    for d in _get_cookie_search_dirs(base_dir):
        candidate_paths.extend([
            d / "www.youtube.com_cookies.txt",
            d / "cookies.txt",
        ])
    secrets_dir = Path("/etc/secrets")
    if secrets_dir.is_dir():
        candidate_paths.extend(list(secrets_dir.glob("*cookie*.txt")))
        candidate_paths.extend(list(secrets_dir.glob("*.txt")))

    for candidate in candidate_paths:
        if candidate.exists() and candidate.is_file():
            try:
                content = candidate.read_text(encoding="utf-8", errors="ignore")
            except Exception:
                continue
            if not _has_valid_cookie_lines(content):
                logger.warning(f"Cookie file {candidate} has no valid cookie rows; skipping")
                continue
            writable_cookie_file = job_dir / "yt_cookies.txt"
            shutil.copyfile(str(candidate), str(writable_cookie_file))
            logger.info(f"Loaded YouTube authentication cookies from {candidate}")
            return str(writable_cookie_file)

    logger.info("No YouTube cookies detected; proceeding with public client strategies")
    return None


def resolve_cookies_browser(base_dir: Optional[Path] = None) -> Optional[Tuple[str, ...]]:
    """
    Optional desktop-mode browser cookie extraction (e.g. YOUTUBE_COOKIES_BROWSER=edge or cookies_browser.txt).
    Returns yt-dlp's cookiesfrombrowser tuple, or None if not configured.
    """
    browser = (os.environ.get("YOUTUBE_COOKIES_BROWSER") or "").strip()
    if not browser:
        for d in _get_cookie_search_dirs(base_dir):
            cfg = d / "cookies_browser.txt"
            if cfg.exists() and cfg.is_file():
                try:
                    for line in cfg.read_text(encoding="utf-8", errors="ignore").splitlines():
                        val = line.strip()
                        if val and not val.startswith("#"):
                            browser = val
                            break
                except Exception:
                    pass
            if browser:
                break
    if not browser:
        return None
    parts = tuple(p.strip() for p in browser.split(":", 1) if p.strip())
    return parts or None


def get_youtube_diagnostics(base_dir: Optional[Path] = None) -> Dict[str, Any]:
    """Returns non-sensitive YouTube extraction capabilities for /api/health."""
    import yt_dlp

    js_runtimes = detect_js_runtimes()
    pot_info = detect_pot_provider(js_runtimes)
    proxy_configured = bool(
        (os.environ.get("YOUTUBE_PROXY") or os.environ.get("HTTPS_PROXY") or os.environ.get("HTTP_PROXY") or "").strip()
    )

    env_cookies = (os.environ.get("YOUTUBE_COOKIES") or os.environ.get("COOKIES_TXT") or "").strip()
    cookies_configured = bool(env_cookies and _has_valid_cookie_lines(_normalize_cookie_text(env_cookies)))
    if not cookies_configured:
        candidate_diag_paths = [
            Path("/etc/secrets/www.youtube.com_cookies.txt"),
            Path("/etc/secrets/cookies.txt"),
            Path("/etc/secrets/yt_cookies.txt"),
        ]
        for d in _get_cookie_search_dirs(base_dir):
            candidate_diag_paths.append(d / "www.youtube.com_cookies.txt")
        for path in candidate_diag_paths:
            if path.exists() and path.is_file():
                cookies_configured = True
                break

    return {
        "yt_dlp_version": yt_dlp.version.__version__,
        "js_runtimes": sorted(js_runtimes.keys()),
        "pot_provider": pot_info["mode"],
        "cookies_configured": cookies_configured,
        "proxy_configured": proxy_configured,
    }


def _get_chrome_impersonate_target() -> Optional[Any]:
    """Returns ImpersonateTarget('chrome') if curl_cffi is available, else None."""
    try:
        if importlib.util.find_spec("curl_cffi") is None:
            return None
        from yt_dlp.networking.impersonate import ImpersonateTarget

        return ImpersonateTarget(client="chrome")
    except Exception:
        return None


def _build_strategies(
    cookie_path: Optional[str],
    pot_extractor_args: Dict[str, Any],
    chrome_impersonate: Optional[Any],
    cookies_browser: Optional[Tuple[str, ...]] = None,
) -> List[Dict[str, Any]]:
    """Builds prioritized extraction strategies from most reliable to fallback."""
    strategies: List[Dict[str, Any]] = []

    def merge_args(youtube_args: Optional[Dict[str, Any]]) -> Dict[str, Any]:
        merged = dict(pot_extractor_args)
        if youtube_args:
            merged["youtube"] = youtube_args
        return merged

    if cookie_path:
        strategies.extend([
            {
                "name": "web (authenticated)",
                "cookiefile": cookie_path,
                "extractor_args": merge_args({"player_client": ["web"]}),
                "impersonate": chrome_impersonate,
            },
            {
                "name": "mweb (authenticated)",
                "cookiefile": cookie_path,
                "extractor_args": merge_args({"player_client": ["mweb"]}),
            },
            {
                "name": "web_safari (authenticated)",
                "cookiefile": cookie_path,
                "extractor_args": merge_args({"player_client": ["web_safari"]}),
                "impersonate": chrome_impersonate,
            },
            {
                "name": "default (authenticated)",
                "cookiefile": cookie_path,
                "extractor_args": merge_args(None),
            },
        ])
    elif cookies_browser:
        strategies.extend([
            {
                "name": f"web (browser:{cookies_browser[0]})",
                "cookiesfrombrowser": cookies_browser,
                "extractor_args": merge_args({"player_client": ["web"]}),
                "impersonate": chrome_impersonate,
            },
            {
                "name": f"default (browser:{cookies_browser[0]})",
                "cookiesfrombrowser": cookies_browser,
                "extractor_args": merge_args(None),
            },
        ])

    strategies.extend([
        {
            "name": "android_vr (public)",
            "cookiefile": None,
            "extractor_args": merge_args({"player_client": ["android_vr"]}),
        },
        {
            "name": "android (public)",
            "cookiefile": None,
            "extractor_args": merge_args({"player_client": ["android"]}),
        },
        {
            "name": "web_safari (public)",
            "cookiefile": None,
            "extractor_args": merge_args({"player_client": ["web_safari"]}),
            "impersonate": chrome_impersonate,
        },
        {
            "name": "tv (public)",
            "cookiefile": None,
            "extractor_args": merge_args({"player_client": ["tv"]}),
        },
        {
            "name": "tv_simply (public)",
            "cookiefile": None,
            "extractor_args": merge_args({"player_client": ["tv_simply"]}),
        },
        {
            "name": "mweb (public)",
            "cookiefile": None,
            "extractor_args": merge_args({"player_client": ["mweb"]}),
        },
        {
            "name": "ios (public)",
            "cookiefile": None,
            "extractor_args": merge_args({"player_client": ["ios"]}),
        },
        {
            "name": "web (public)",
            "cookiefile": None,
            "extractor_args": merge_args({"player_client": ["web"]}),
            "impersonate": chrome_impersonate,
        },
        {
            "name": "default (public)",
            "cookiefile": None,
            "extractor_args": merge_args(None),
        },
    ])

    return strategies


def format_youtube_error(errors: List[Tuple[str, str]]) -> str:
    """Produces a clear, user-friendly error from all failed yt-dlp strategy attempts."""
    if not errors:
        return "YouTube processing failed: no extraction strategies succeeded."

    combined_lower = "\n".join(msg.lower() for _, msg in errors)

    is_bot_or_ip_block = any(
        marker in combined_lower
        for marker in (
            "failed to extract any player response",
            "sign in to confirm",
            "not a bot",
            "403",
            "forbidden",
            "page needs to be reloaded",
            "http error 429",
            "too many requests",
        )
    )

    if is_bot_or_ip_block:
        sample_strategy, sample_msg = errors[0]
        first_line = sample_msg.splitlines()[0].strip()
        if len(first_line) > 180:
            first_line = first_line[:177] + "..."
        return (
            "YouTube blocked extraction from the cloud server's datacenter IP (bot verification). "
            "Use the 'Direct Audio Upload' tab for instant separation, connect your local PureStem backend via 'Server URL', "
            f"or set YOUTUBE_PROXY / fresh YOUTUBE_COOKIES on the backend. [First error ({sample_strategy}): {first_line}]"
        )

    last_strategy, last_msg = errors[-1]
    clean_last = last_msg.splitlines()[0].strip()
    return f"YouTube processing failed ({last_strategy}): {clean_last}"


def download_youtube_audio(
    youtube_url: str,
    job_dir: Path,
    user_title: Optional[str] = None,
    base_dir: Optional[Path] = None,
    is_cancelled: Optional[Callable[[], bool]] = None,
) -> str:
    """
    Downloads the best audio track from a YouTube URL into job_dir/input.wav.
    Returns the extracted video title.
    Raises RuntimeError with a descriptive message if all strategies fail.
    """
    import yt_dlp

    out_template = str(job_dir / "input.%(ext)s")
    cookie_path = resolve_cookie_file(job_dir, base_dir=base_dir)
    cookies_browser = None if cookie_path else resolve_cookies_browser(base_dir=base_dir)
    js_runtimes = detect_js_runtimes()
    pot_info = detect_pot_provider(js_runtimes)
    chrome_impersonate = _get_chrome_impersonate_target()

    logger.info(
        "YouTube extractor config: yt-dlp=%s, js_runtimes=%s, pot=%s, impersonate=%s, cookies=%s",
        yt_dlp.version.__version__,
        list(js_runtimes.keys()) or ["none"],
        pot_info["mode"],
        bool(chrome_impersonate),
        bool(cookie_path),
    )

    # IMPORTANT: Do NOT set a global desktop User-Agent in http_headers;
    # doing so overrides yt-dlp's client-specific Android/iOS/TV headers and breaks extraction.
    base_ydl_opts: Dict[str, Any] = {
        "format": "bestaudio[acodec!=none]/best[acodec!=none]/bestaudio/best",
        "outtmpl": out_template,
        "source_address": "0.0.0.0",
        "nocheckcertificate": True,
        "geo_bypass": True,
        "retries": 1,
        "fragment_retries": 1,
        "socket_timeout": 15,
        "remote_components": ["ejs:github"],
        "http_headers": {
            "Accept-Language": "en-US,en;q=0.9",
        },
        "postprocessors": [
            {
                "key": "FFmpegExtractAudio",
                "preferredcodec": "wav",
            }
        ],
    }

    if js_runtimes:
        base_ydl_opts["js_runtimes"] = js_runtimes

    proxy_url = (
        os.environ.get("YOUTUBE_PROXY")
        or os.environ.get("HTTPS_PROXY")
        or os.environ.get("HTTP_PROXY")
    )
    if proxy_url and proxy_url.strip():
        base_ydl_opts["proxy"] = proxy_url.strip()
        logger.info("Routing YouTube extraction through configured proxy")

    strategies = _build_strategies(
        cookie_path=cookie_path,
        pot_extractor_args=pot_info["extractor_args"],
        chrome_impersonate=chrome_impersonate,
        cookies_browser=cookies_browser,
    )

    raw_title = user_title or "YouTube Song"
    errors: List[Tuple[str, str]] = []
    public_ip_block_streak = 0

    for strategy in strategies:
        if is_cancelled and is_cancelled():
            raise RuntimeError("Job was cancelled.")
        current_opts = dict(base_ydl_opts)
        if strategy.get("cookiefile"):
            current_opts["cookiefile"] = strategy["cookiefile"]
        if strategy.get("cookiesfrombrowser"):
            current_opts["cookiesfrombrowser"] = strategy["cookiesfrombrowser"]
        if strategy.get("extractor_args"):
            current_opts["extractor_args"] = strategy["extractor_args"]
        if strategy.get("impersonate") is not None:
            current_opts["impersonate"] = strategy["impersonate"]

        try:
            logger.info(f"Attempting YouTube extraction strategy: {strategy['name']}")
            with yt_dlp.YoutubeDL(current_opts) as ydl:
                info = ydl.extract_info(youtube_url, download=True)
                raw_title = (info or {}).get("title") or raw_title
                logger.info(f"YouTube extraction succeeded with strategy: {strategy['name']}")
                return raw_title
        except Exception as yt_err:
            err_str = str(yt_err)
            errors.append((strategy["name"], err_str))
            logger.warning(f"Strategy {strategy['name']} failed: {err_str}")

            err_lower = err_str.lower()
            is_ip_block = any(
                marker in err_lower
                for marker in (
                    "failed to extract any player response",
                    "http error 429",
                    "too many requests",
                    "http error 403",
                )
            )
            if "(public)" in strategy["name"] and is_ip_block:
                public_ip_block_streak += 1
                if public_ip_block_streak >= 3:
                    logger.warning("Aborting remaining strategies after 3 consecutive public IP/rate-limit blocks")
                    break
            else:
                public_ip_block_streak = 0
            continue

    raise RuntimeError(format_youtube_error(errors))
