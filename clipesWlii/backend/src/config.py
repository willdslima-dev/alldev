"""Configurações persistentes e caminhos do ClipesWill (100% local e gratuito)."""

from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any, Dict

try:
    import truststore
    truststore.inject_into_ssl()
except Exception:
    pass

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent
DATA_DIR = PROJECT_ROOT / "data"
UPLOADS_DIR = DATA_DIR / "uploads"
CLIPS_DIR = DATA_DIR / "clips"
CACHE_DIR = DATA_DIR / "cache"
GENERATED_DIR = DATA_DIR / "generated"
VOICE_WORK_DIR = DATA_DIR / "voice_work"
DB_PATH = DATA_DIR / "clipeswill.db"
SETTINGS_PATH = DATA_DIR / "settings.json"
FONTS_DIR = BACKEND_DIR / "fonts"

for _folder in (DATA_DIR, UPLOADS_DIR, CLIPS_DIR, CACHE_DIR, GENERATED_DIR, VOICE_WORK_DIR, FONTS_DIR):
    _folder.mkdir(parents=True, exist_ok=True)

DEFAULT_SETTINGS: Dict[str, Any] = {
    "transcription_provider": "auto",  # auto | whisper | youtube_captions
    "whisper_model": "base",           # tiny | base | small | medium
    "transcription_language": "",      # "" = auto-detect (pt, en, es...)
    "llm_provider": "auto",            # auto | ollama | gemini | groq | openrouter | openai | heuristic
    "ollama_base_url": "http://localhost:11434",
    "ollama_model": "",
    "gemini_api_key": "",
    "gemini_model": "gemini-2.5-flash",
    "groq_api_key": "",
    "groq_model": "llama-3.3-70b-versatile",
    "openrouter_api_key": "",
    "openrouter_model": "meta-llama/llama-3.3-70b-instruct:free",
    "openai_api_key": "",
    "openai_model": "gpt-4o-mini",
    "default_caption_template": "hormozi",
    "default_crop_mode": "auto_opus",   # auto_opus | split_top_bottom | face_track | split_blur | center
    "output_resolution": "720p",        # 720p (720x1280) | 1080p (1080x1920)
    "default_clip_length": "auto",      # auto | short (<30s) | medium (30-60s) | long (60-90s)
    "max_clips": 6,
}

_SETTINGS_LOCK = threading.RLock()


def load_settings() -> Dict[str, Any]:
    with _SETTINGS_LOCK:
        merged = dict(DEFAULT_SETTINGS)
        if SETTINGS_PATH.exists():
            try:
                stored = json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
                if isinstance(stored, dict):
                    merged.update({k: v for k, v in stored.items() if k in DEFAULT_SETTINGS})
            except Exception:
                pass
        return merged


def save_settings(updates: Dict[str, Any]) -> Dict[str, Any]:
    with _SETTINGS_LOCK:
        current = load_settings()
        for key, value in updates.items():
            if key in DEFAULT_SETTINGS and value is not None:
                current[key] = value
        SETTINGS_PATH.write_text(
            json.dumps(current, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
        return current
