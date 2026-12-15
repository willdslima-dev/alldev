"""Download de vídeos (YouTube, Twitch, Kick e URLs diretas) e legendas nativas via yt-dlp."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

import yt_dlp

from .ffmpeg_utils import get_ffmpeg_dir


def fetch_url_metadata(url: str) -> Dict[str, Any]:
    """Busca título, duração, canal e thumbnail de uma URL sem baixar o vídeo."""
    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "skip_download": True,
        "noplaylist": True,
        "extract_flat": False,
        "ffmpeg_location": get_ffmpeg_dir(),
    }
    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=False)
        return {
            "id": info.get("id") or "",
            "title": info.get("title") or "Vídeo sem título",
            "duration": float(info.get("duration") or 0),
            "thumbnail": info.get("thumbnail") or "",
            "uploader": info.get("uploader") or info.get("channel") or "",
            "webpage_url": info.get("webpage_url") or url,
            "extractor": info.get("extractor_key") or "generic",
        }


def download_video_from_url(
    url: str,
    dest_dir: Path,
    *,
    start_sec: Optional[float] = None,
    end_sec: Optional[float] = None,
    progress_cb: Optional[Callable[[float, str], None]] = None,
) -> Dict[str, Any]:
    """Baixa o vídeo em MP4 até 1080p usando yt-dlp + FFmpeg local."""
    dest_dir.mkdir(parents=True, exist_ok=True)
    outtmpl = str(dest_dir / "source.%(ext)s")

    def _hook(d: Dict[str, Any]) -> None:
        if not progress_cb:
            return
        status = d.get("status")
        if status == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            downloaded = d.get("downloaded_bytes") or 0
            if total > 0:
                pct = min(99.0, (downloaded / total) * 100.0)
                progress_cb(pct, f"Baixando vídeo ({pct:.0f}%)...")
            else:
                progress_cb(35.0, "Baixando stream de vídeo...")
        elif status == "finished":
            progress_cb(100.0, "Download concluído, preparando mídia...")

    ydl_opts: Dict[str, Any] = {
        "format": (
            "bestvideo[height<=1080][ext=mp4]+bestaudio[ext=m4a]/"
            "bestvideo[height<=1080]+bestaudio/"
            "best[height<=1080][ext=mp4]/best[height<=1080]/best"
        ),
        "merge_output_format": "mp4",
        "outtmpl": outtmpl,
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
        "ffmpeg_location": get_ffmpeg_dir(),
        "progress_hooks": [_hook],
        "retries": 3,
        "fragment_retries": 3,
    }

    if start_sec is not None and end_sec is not None and end_sec > start_sec:
        from yt_dlp.utils import download_range_func
        ydl_opts["download_ranges"] = download_range_func(None, [(float(start_sec), float(end_sec))])
        ydl_opts["force_keyframes_at_cuts"] = True

    with yt_dlp.YoutubeDL(ydl_opts) as ydl:
        info = ydl.extract_info(url, download=True)

    candidates = sorted(
        [p for p in dest_dir.glob("source.*") if p.suffix.lower() in {".mp4", ".mkv", ".webm", ".mov"}],
        key=lambda p: p.stat().st_size,
        reverse=True,
    )
    if not candidates:
        raise RuntimeError("Não foi possível localizar o arquivo de vídeo baixado.")

    video_file = candidates[0]
    return {
        "video_path": video_file,
        "title": info.get("title") or video_file.stem,
        "duration": float(info.get("duration") or 0),
        "thumbnail": info.get("thumbnail") or "",
        "uploader": info.get("uploader") or info.get("channel") or "",
    }


def extract_youtube_word_captions(url: str, dest_dir: Path, preferred_lang: str = "") -> Optional[Dict[str, Any]]:
    """Tenta extrair legendas json3 com timestamps de palavras direto do YouTube (instantâneo e gratuito)."""
    dest_dir.mkdir(parents=True, exist_ok=True)
    langs = [preferred_lang] if preferred_lang else ["pt", "pt-BR", "en", "es"]
    ydl_opts: Dict[str, Any] = {
        "skip_download": True,
        "writesubtitles": True,
        "writeautomaticsub": True,
        "subtitleslangs": langs,
        "subtitlesformat": "json3",
        "outtmpl": str(dest_dir / "yt_subs.%(ext)s"),
        "noplaylist": True,
        "quiet": True,
        "no_warnings": True,
    }
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
    except Exception:
        return None

    sub_files = sorted(dest_dir.glob("yt_subs*.json3"))
    if not sub_files:
        return None

    sub_file = sub_files[0]
    try:
        payload = json.loads(sub_file.read_text(encoding="utf-8"))
    except Exception:
        return None
    finally:
        for f in sub_files:
            f.unlink(missing_ok=True)

    words: List[Dict[str, Any]] = []
    events = payload.get("events") or []
    for ev in events:
        t_start = int(ev.get("tStartMs") or 0)
        d_dur = int(ev.get("dDurationMs") or 1200)
        segs = ev.get("segs") or []
        if not segs:
            continue
        raw_tokens = []
        for seg in segs:
            txt = (seg.get("utf8") or "").replace("\n", " ").strip()
            if not txt:
                continue
            offset = int(seg.get("tOffsetMs") or 0)
            for piece in txt.split():
                raw_tokens.append((t_start + offset, piece))
        if not raw_tokens:
            continue
        for idx, (w_start, w_text) in enumerate(raw_tokens):
            if idx + 1 < len(raw_tokens):
                w_end = max(w_start + 80, raw_tokens[idx + 1][0])
            else:
                w_end = max(w_start + 180, min(t_start + d_dur, w_start + 700))
            words.append({
                "text": w_text,
                "start": w_start,
                "end": w_end,
                "confidence": 0.92,
            })

    if len(words) < 10:
        return None

    detected_lang = "pt"
    m = re.search(r"yt_subs\.([a-zA-Z\-]+)\.json3", sub_file.name)
    if m:
        detected_lang = m.group(1)
    elif info and info.get("language"):
        detected_lang = str(info.get("language"))

    full_text = " ".join(w["text"] for w in words)
    return {
        "words": words,
        "text": full_text,
        "language_code": detected_lang,
        "provider": "youtube_captions",
    }
