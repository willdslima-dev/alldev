"""Local voice cloning and portrait-video generation."""

from __future__ import annotations

import importlib.util
import threading
from pathlib import Path
from typing import Any, Dict

from .ffmpeg_utils import run_ffmpeg

_XTTS_MODEL_NAME = "tts_models/multilingual/multi-dataset/xtts_v2"
_MODEL_LOCK = threading.Lock()
_INFERENCE_LOCK = threading.Lock()
_XTTS_MODEL: Any = None


def voice_engine_status() -> Dict[str, Any]:
    installed = all(importlib.util.find_spec(module) is not None for module in ("TTS", "torch", "torchaudio"))
    return {
        "installed": installed,
        "model": "XTTS-v2",
        "device": "CPU",
        "message": (
            "Motor pronto. O modelo será baixado no primeiro uso."
            if installed
            else "Instale as dependências do motor local para clonar voz."
        ),
    }


def _get_model() -> Any:
    global _XTTS_MODEL
    if _XTTS_MODEL is not None:
        return _XTTS_MODEL

    with _MODEL_LOCK:
        if _XTTS_MODEL is not None:
            return _XTTS_MODEL
        try:
            from TTS.api import TTS
        except ImportError as exc:
            raise RuntimeError(
                "Motor de voz não instalado. No backend, execute: "
                "python -m pip install -r requirements.txt"
            ) from exc

        _XTTS_MODEL = TTS(model_name=_XTTS_MODEL_NAME, progress_bar=True, gpu=False)
    return _XTTS_MODEL


def synthesize_voice(reference_audio: Path, text: str, language: str, output_audio: Path) -> None:
    model = _get_model()
    output_audio.parent.mkdir(parents=True, exist_ok=True)
    with _INFERENCE_LOCK:
        model.tts_to_file(
            text=text,
            speaker_wav=str(reference_audio),
            language=language,
            file_path=str(output_audio),
        )
    if not output_audio.is_file() or output_audio.stat().st_size == 0:
        raise RuntimeError("O motor de voz terminou sem produzir um arquivo de áudio.")


def render_portrait_video(portrait: Path, audio: Path, output_video: Path) -> None:
    output_video.parent.mkdir(parents=True, exist_ok=True)
    result = run_ffmpeg(
        [
            "-y",
            "-loop",
            "1",
            "-framerate",
            "30",
            "-i",
            str(portrait),
            "-i",
            str(audio),
            "-vf",
            "scale=720:1280:force_original_aspect_ratio=increase,"
            "crop=720:1280,"
            "zoompan=z='min(zoom+0.0003,1.04)':d=1:s=720x1280:fps=30",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-tune",
            "stillimage",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "160k",
            "-shortest",
            str(output_video),
        ],
        timeout=900,
    )
    if result.returncode != 0 or not output_video.is_file():
        details = (result.stderr or result.stdout or "FFmpeg não gerou o vídeo.")[-2000:]
        raise RuntimeError(f"Falha ao renderizar o vídeo: {details}")

