"""Configuração central, detecção automática de hardware e leitura/gravação do .env."""

from __future__ import annotations

import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict

from dotenv import dotenv_values, set_key

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
VOICES_DIR = DATA_DIR / "voices"
AVATARS_DIR = DATA_DIR / "avatars"
MODELS_DIR = DATA_DIR / "models"
TEMP_DIR = DATA_DIR / "temp"
BIN_DIR = DATA_DIR / "bin"
OUTPUT_DIR = ROOT_DIR / "output"
FRONTEND_DIR = ROOT_DIR / "frontend"
ENV_PATH = ROOT_DIR / ".env"
DB_PATH = DATA_DIR / "estudio.db"

for _d in (DATA_DIR, VOICES_DIR, AVATARS_DIR, MODELS_DIR, TEMP_DIR, BIN_DIR, OUTPUT_DIR):
    _d.mkdir(parents=True, exist_ok=True)


DEFAULT_SETTINGS: Dict[str, str] = {
    "EXECUTION_MODE": "local",          # "local" ou "api"
    "LOCAL_VOICE_ENGINE": "xtts",       # "xtts" (Coqui XTTS v2 PT) ou "instant" (Neural Leve + Timbre)
    "LOCAL_LIPSYNC_ENGINE": "wav2lip",  # "wav2lip" (ONNX CPU)
    "API_VOICE_PROVIDER": "elevenlabs", # "elevenlabs" ou "fishaudio"
    "API_LIPSYNC_PROVIDER": "synclabs", # "synclabs" ou "heygen"
    "ELEVENLABS_API_KEY": "",
    "FISH_AUDIO_API_KEY": "",
    "FISH_AUDIO_MODEL_ID": "",
    "SYNCLABS_API_KEY": "",
    "HEYGEN_API_KEY": "",
}


def ensure_env_file(default_mode: str = "local") -> None:
    """Garante que o arquivo .env exista com valores padrão seguros."""
    if not ENV_PATH.exists():
        lines = [
            "# Configurações geradas automaticamente pelo Estúdio Clone",
            f"EXECUTION_MODE={default_mode}",
            "LOCAL_VOICE_ENGINE=xtts",
            "LOCAL_LIPSYNC_ENGINE=wav2lip",
            "API_VOICE_PROVIDER=elevenlabs",
            "API_LIPSYNC_PROVIDER=synclabs",
            "ELEVENLABS_API_KEY=",
            "FISH_AUDIO_API_KEY=",
            "FISH_AUDIO_MODEL_ID=",
            "SYNCLABS_API_KEY=",
            "HEYGEN_API_KEY=",
            "",
        ]
        ENV_PATH.write_text("\n".join(lines), encoding="utf-8")


def load_settings() -> Dict[str, str]:
    """Lê todas as configurações atuais do arquivo .env."""
    ensure_env_file()
    raw = dotenv_values(ENV_PATH)
    merged: Dict[str, str] = {}
    for k, default_val in DEFAULT_SETTINGS.items():
        val = raw.get(k)
        merged[k] = str(val).strip() if val is not None else default_val
    return merged


def save_settings(updates: Dict[str, Any]) -> Dict[str, str]:
    """Salva configurações e chaves de API diretamente no .env sem edição manual."""
    ensure_env_file()
    current = load_settings()
    for key, value in updates.items():
        if key in DEFAULT_SETTINGS and value is not None:
            clean_val = str(value).strip()
            set_key(str(ENV_PATH), key, clean_val, quote_mode="never")
            os.environ[key] = clean_val
            current[key] = clean_val
    return current


def mask_key(val: str) -> str:
    if not val:
        return ""
    if len(val) <= 8:
        return "•" * len(val)
    return f"{val[:4]}{'•' * (len(val) - 8)}{val[-4:]}"


def _get_total_ram_gb() -> float:
    try:
        if sys.platform == "darwin":
            out = subprocess.check_output(["sysctl", "-n", "hw.memsize"], text=True, timeout=3).strip()
            return round(int(out) / (1024**3), 1)
        if sys.platform.startswith("linux"):
            with open("/proc/meminfo", "r", encoding="utf-8") as f:
                for line in f:
                    if line.startswith("MemTotal:"):
                        kb = int(line.split()[1])
                        return round(kb / (1024**2), 1)
    except Exception:
        pass
    return 0.0


def _get_cpu_name() -> str:
    try:
        if sys.platform == "darwin":
            return subprocess.check_output(
                ["sysctl", "-n", "machdep.cpu.brand_string"], text=True, timeout=3
            ).strip()
    except Exception:
        pass
    return platform.processor() or platform.machine()


def detect_hardware(ffmpeg_path: str = "") -> Dict[str, Any]:
    """Inspeciona SO, CPU, RAM, Python, FFmpeg e GPU NVIDIA CUDA."""
    os_name = f"{platform.system()} {platform.release()} ({platform.machine()})"
    if sys.platform == "darwin":
        mac_ver = platform.mac_ver()[0]
        if mac_ver:
            os_name = f"macOS {mac_ver} ({platform.machine()})"

    cpu_name = _get_cpu_name()
    ram_gb = _get_total_ram_gb()
    python_ver = sys.version.split()[0]

    has_cuda = False
    has_mps = False
    gpu_name = "Não detectada (CPU)"
    vram_gb = 0.0

    try:
        import torch

        if torch.cuda.is_available():
            has_cuda = True
            gpu_name = torch.cuda.get_device_name(0)
            props = torch.cuda.get_device_properties(0)
            vram_gb = round(props.total_memory / (1024**3), 1)
        elif hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            has_mps = True
            gpu_name = f"{cpu_name} (Apple Metal / GPU Integrada — {ram_gb} GB Memória Unificada)"
    except Exception:
        pass

    strong_nvidia = has_cuda and vram_gb >= 8.0
    ffmpeg_ok = bool(ffmpeg_path and Path(ffmpeg_path).exists()) or bool(shutil.which("ffmpeg"))

    if strong_nvidia:
        recommended_profile = "nvidia_full_local"
        recommendation_label = (
            f"GPU NVIDIA {gpu_name} ({vram_gb} GB VRAM) detectada: "
            "Modo 100% Local e Gratuito ativado (XTTS v2 + Lip-Sync Local)."
        )
    else:
        recommended_profile = "dual_cpu_and_api"
        recommendation_label = (
            f"Sem GPU NVIDIA CUDA dedicada ({cpu_name} • {ram_gb} GB RAM): "
            "Configurado em Modo Duplo — Modo Local Leve na CPU (ativo e gratuito para testar agora) "
            "+ Modo API pronto nas Configurações (ElevenLabs/Fish Audio + Sync Labs/HeyGen)."
        )

    return {
        "os": os_name,
        "cpu": cpu_name,
        "ram_gb": ram_gb,
        "python": python_ver,
        "ffmpeg_ok": ffmpeg_ok,
        "ffmpeg_path": ffmpeg_path or shutil.which("ffmpeg") or "",
        "has_cuda": has_cuda,
        "has_mps": has_mps,
        "gpu_name": gpu_name,
        "vram_gb": vram_gb,
        "strong_nvidia": strong_nvidia,
        "recommended_profile": recommended_profile,
        "recommendation_label": recommendation_label,
    }
