"""Utilitários de FFmpeg nativo (Apple Silicon / multiplataforma) e inspeção rápida de mídia."""

from __future__ import annotations

import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional

import cv2
import imageio_ffmpeg

from .config import DATA_DIR

_BIN_DIR = DATA_DIR / "bin"
_FFMPEG_CACHE: Optional[str] = None


def get_ffmpeg_exe() -> str:
    """Retorna um caminho executável chamado 'ffmpeg' (cria symlink se necessário para yt-dlp)."""
    global _FFMPEG_CACHE
    if _FFMPEG_CACHE and Path(_FFMPEG_CACHE).exists():
        return _FFMPEG_CACHE

    sys_ffmpeg = shutil.which("ffmpeg")
    if sys_ffmpeg:
        _FFMPEG_CACHE = sys_ffmpeg
        return sys_ffmpeg

    raw_exe = imageio_ffmpeg.get_ffmpeg_exe()
    _BIN_DIR.mkdir(parents=True, exist_ok=True)
    symlink_path = _BIN_DIR / ("ffmpeg.exe" if os.name == "nt" else "ffmpeg")
    try:
        if symlink_path.exists() or symlink_path.is_symlink():
            if symlink_path.resolve() != Path(raw_exe).resolve():
                symlink_path.unlink()
        if not symlink_path.exists():
            try:
                os.symlink(raw_exe, symlink_path)
            except OSError:
                if os.name != "nt":
                    raise
                os.link(raw_exe, symlink_path)
        _FFMPEG_CACHE = str(symlink_path)
    except OSError:
        _FFMPEG_CACHE = raw_exe
    return _FFMPEG_CACHE


def get_ffmpeg_dir() -> str:
    return str(Path(get_ffmpeg_exe()).parent)


def ffmpeg_escape_filter_path(path: Path) -> str:
    """Escapa caminho para uso dentro de filtros subtitles/ass do FFmpeg."""
    raw = str(path.resolve()).replace("\\", "/")
    raw = raw.replace(":", "\\:")
    raw = raw.replace("'", r"\'")
    raw = raw.replace("[", r"\[")
    raw = raw.replace("]", r"\]")
    raw = raw.replace(",", r"\,")
    raw = raw.replace(";", r"\;")
    return raw


def round_to_even(val: float | int) -> int:
    n = max(2, int(round(val)))
    return n if n % 2 == 0 else n - 1


def run_ffmpeg(args: List[str], timeout: int = 900) -> subprocess.CompletedProcess:
    cmd = [get_ffmpeg_exe(), *args]
    return subprocess.run(
        cmd,
        capture_output=True,
        text=True,
        timeout=timeout,
    )


def probe_video(video_path: Path) -> Dict[str, Any]:
    """Inspeciona largura, altura, duração, FPS e presença de áudio usando FFmpeg + OpenCV."""
    width, height, duration, fps, has_audio = 1920, 1080, 0.0, 30.0, False

    try:
        res = run_ffmpeg(["-hide_banner", "-i", str(video_path)], timeout=20)
        info_txt = (res.stderr or "") + "\n" + (res.stdout or "")
        dur_m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", info_txt)
        if dur_m:
            duration = int(dur_m.group(1)) * 3600 + int(dur_m.group(2)) * 60 + float(dur_m.group(3))
        vid_m = re.search(r"Stream #\d+:\d+.*Video:.*?,\s*(\d{2,5})x(\d{2,5})", info_txt)
        if vid_m:
            width = int(vid_m.group(1))
            height = int(vid_m.group(2))
        fps_m = re.search(r"(\d+(?:\.\d+)?)\s*fps", info_txt)
        if fps_m:
            fps = float(fps_m.group(1))
        has_audio = "Audio:" in info_txt
    except Exception:
        pass

    if duration <= 0 or width <= 0:
        cap = cv2.VideoCapture(str(video_path))
        if cap.isOpened():
            width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or width)
            height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or height)
            fps = float(cap.get(cv2.CAP_PROP_FPS) or fps)
            frames = float(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0.0)
            if fps > 0 and frames > 0:
                duration = frames / fps
            cap.release()

    fps = min(60.0, max(15.0, fps if fps > 0 else 30.0))
    return {
        "width": width,
        "height": height,
        "duration": max(0.0, duration),
        "fps": round(fps, 2),
        "has_audio": has_audio,
    }


def extract_thumbnail(video_path: Path, output_jpg: Path, timestamp_sec: float = 1.0) -> bool:
    output_jpg.parent.mkdir(parents=True, exist_ok=True)
    res = run_ffmpeg(
        [
            "-y",
            "-ss", f"{max(0.0, timestamp_sec):.2f}",
            "-i", str(video_path),
            "-frames:v", "1",
            "-vf", "scale=480:-2",
            "-q:v", "4",
            str(output_jpg),
        ],
        timeout=45,
    )
    return res.returncode == 0 and output_jpg.exists()
