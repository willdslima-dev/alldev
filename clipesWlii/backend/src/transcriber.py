"""Motor de transcrição 100% gratuito com legendas word-level instantâneas + OpenAI Whisper local (CDN Azure)."""

from __future__ import annotations

import json
import re
import threading
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from .config import CACHE_DIR, load_settings
from .downloader import extract_youtube_word_captions
from .ffmpeg_utils import get_ffmpeg_dir, run_ffmpeg

_MODEL_LOCK = threading.Lock()
_LOADED_OPENAI_WHISPER: Dict[str, Any] = {}

SENTENCE_END_RE = re.compile(r"[.!?…。！？][\"'”’)\]]*$")
CLAUSE_END_RE = re.compile(r"[,;:—–\-][\"'”’)\]]*$")


def _get_openai_whisper_model(model_size: str):
    """Carrega OpenAI Whisper oficial (baixa de openaipublic.azureedge.net — compatível com redes corporativas)."""
    import os
    import whisper

    # Garante que o subprocesso interno do whisper encontre o nosso ffmpeg
    ffmpeg_dir = get_ffmpeg_dir()
    if ffmpeg_dir not in os.environ.get("PATH", ""):
        os.environ["PATH"] = f"{ffmpeg_dir}:{os.environ.get('PATH', '')}"

    size = (model_size or "base").strip().lower()
    if size not in {"tiny", "base", "small", "medium"}:
        size = "base"

    with _MODEL_LOCK:
        if size not in _LOADED_OPENAI_WHISPER:
            model_cache = CACHE_DIR / "openai_whisper_models"
            model_cache.mkdir(parents=True, exist_ok=True)
            _LOADED_OPENAI_WHISPER[size] = whisper.load_model(
                size,
                device="cpu",
                download_root=str(model_cache),
            )
        return _LOADED_OPENAI_WHISPER[size]


def _prepare_16k_audio(video_path: Path) -> Path:
    audio_path = video_path.with_name(f"{video_path.stem}.16k.wav")
    if audio_path.exists() and audio_path.stat().st_size > 1024:
        return audio_path
    res = run_ffmpeg(
        [
            "-y",
            "-i", str(video_path),
            "-vn",
            "-ac", "1",
            "-ar", "16000",
            "-c:a", "pcm_s16le",
            str(audio_path),
        ],
        timeout=600,
    )
    if res.returncode == 0 and audio_path.exists() and audio_path.stat().st_size > 0:
        return audio_path
    return video_path


def format_ms_to_mmss(ms: int) -> str:
    total_sec = max(0, int(ms) // 1000)
    minutes = total_sec // 60
    seconds = total_sec % 60
    return f"{minutes:02d}:{seconds:02d}"


def parse_mmss_to_seconds(ts: str) -> float:
    parts = [p.strip() for p in str(ts).strip().split(":")]
    try:
        if len(parts) == 3:
            return int(parts[0]) * 3600 + int(parts[1]) * 60 + float(parts[2])
        if len(parts) == 2:
            return int(parts[0]) * 60 + float(parts[1])
        return float(parts[0])
    except (ValueError, IndexError):
        return 0.0


def format_words_into_analysis_lines(
    words: List[Dict[str, Any]],
    min_words: int = 6,
    max_words: int = 22,
    max_duration_ms: int = 9000,
) -> List[Dict[str, Any]]:
    """Agrupa palavras em frases alinhadas com pontuação (engenharia reversa do SupoClip)."""
    if not words:
        return []

    lines: List[Dict[str, Any]] = []
    buf: List[Dict[str, Any]] = []

    def _flush(count: Optional[int] = None) -> None:
        nonlocal buf
        chunk = buf if count is None else buf[:count]
        buf = [] if count is None else buf[count:]
        if not chunk:
            return
        start_ms = int(chunk[0]["start"])
        end_ms = int(chunk[-1]["end"])
        text = " ".join(str(w["text"]).strip() for w in chunk if str(w.get("text", "")).strip())
        for before, after in ((" ,", ","), (" .", "."), (" !", "!"), (" ?", "?"), (" ;", ";"), (" :", ":")):
            text = text.replace(before, after)
        if text:
            lines.append({
                "start_ms": start_ms,
                "end_ms": end_ms,
                "start_sec": round(start_ms / 1000.0, 2),
                "end_sec": round(end_ms / 1000.0, 2),
                "start_time": format_ms_to_mmss(start_ms),
                "end_time": format_ms_to_mmss(end_ms),
                "text": text,
            })

    for w in words:
        buf.append(w)
        dur = int(w["end"]) - int(buf[0]["start"])
        txt = str(w.get("text", "")).strip()
        if len(buf) < min_words:
            continue
        if SENTENCE_END_RE.search(txt):
            _flush()
        elif len(buf) >= max_words + 10 or dur >= int(max_duration_ms * 1.4):
            cut_idx = None
            for idx in range(len(buf) - 2, min_words - 2, -1):
                if CLAUSE_END_RE.search(str(buf[idx].get("text", "")).strip()):
                    cut_idx = idx + 1
                    break
            _flush(cut_idx)
        elif len(buf) >= max_words and CLAUSE_END_RE.search(txt):
            _flush()

    _flush()
    return lines


def load_cached_transcript(video_path: Path) -> Optional[Dict[str, Any]]:
    cache_path = video_path.with_suffix(".transcript_cache.json")
    if not cache_path.exists():
        return None
    try:
        return json.loads(cache_path.read_text(encoding="utf-8"))
    except Exception:
        return None


def save_cached_transcript(video_path: Path, data: Dict[str, Any]) -> Path:
    cache_path = video_path.with_suffix(".transcript_cache.json")
    tmp_path = cache_path.with_suffix(".json.tmp")
    tmp_path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    tmp_path.replace(cache_path)
    return cache_path


def _shift_words_for_range(words: List[Dict[str, Any]], range_start_sec: Optional[float], range_end_sec: Optional[float]) -> List[Dict[str, Any]]:
    """Ajusta timestamps quando apenas uma fatia do vídeo do YouTube foi baixada."""
    if not range_start_sec and not range_end_sec:
        return words
    s_ms = int(round(float(range_start_sec or 0.0) * 1000))
    e_ms = int(round(float(range_end_sec) * 1000)) if range_end_sec else 999_999_999
    shifted = []
    for w in words:
        if w["end"] <= s_ms or w["start"] >= e_ms:
            continue
        ns = max(0, w["start"] - s_ms)
        ne = max(ns + 50, w["end"] - s_ms)
        shifted.append({**w, "start": ns, "end": ne})
    return shifted


def transcribe_video(
    video_path: Path,
    *,
    source_url: Optional[str] = None,
    range_start: Optional[float] = None,
    range_end: Optional[float] = None,
    duration_sec: float = 0.0,
    language_override: Optional[str] = None,
    provider_override: Optional[str] = None,
    whisper_model_override: Optional[str] = None,
    progress_cb: Optional[Callable[[float, str], None]] = None,
) -> Dict[str, Any]:
    """Transcreve o vídeo com timestamps palavra por palavra usando legendas json3 instantâneas ou OpenAI Whisper local."""
    cached = load_cached_transcript(video_path)
    if cached and cached.get("words"):
        if progress_cb:
            progress_cb(100.0, "Transcrição carregada do cache instantâneo!")
        return cached

    settings = load_settings()
    provider = (provider_override or settings.get("transcription_provider") or "auto").lower()
    lang = (language_override if language_override is not None else settings.get("transcription_language", "")).strip() or None
    model_size = whisper_model_override or settings.get("whisper_model") or "base"

    # Em modo "auto" ou "youtube_captions", aproveita as legendas json3 palavra-por-palavra do YouTube em ~1s!
    if provider in ("auto", "youtube_captions") and source_url:
        if progress_cb:
            progress_cb(20.0, "Extraindo legendas sincronizadas palavra por palavra do vídeo...")
        yt_data = extract_youtube_word_captions(source_url, video_path.parent, lang or "")
        if yt_data and yt_data.get("words"):
            adj_words = _shift_words_for_range(yt_data["words"], range_start, range_end)
            if len(adj_words) >= 8:
                yt_data["words"] = adj_words
                yt_data["lines"] = format_words_into_analysis_lines(adj_words)
                yt_data["formatted_transcript"] = "\n".join(
                    f"[{ln['start_time']} - {ln['end_time']}] {ln['text']}" for ln in yt_data["lines"]
                )
                save_cached_transcript(video_path, yt_data)
                # Limpa wav antigo se existir
                video_path.with_name(f"{video_path.stem}.16k.wav").unlink(missing_ok=True)
                if progress_cb:
                    progress_cb(100.0, f"Transcrição instantânea concluída ({len(adj_words)} palavras sincronizadas)!")
                return yt_data

    # Transcrição local via OpenAI Whisper (baixa modelo da CDN oficial Azure — não depende do HuggingFace)
    if progress_cb:
        progress_cb(15.0, f"Preparando áudio 16kHz para Whisper local ({model_size})...")
    audio_path = _prepare_16k_audio(video_path)

    if progress_cb:
        progress_cb(28.0, f"Carregando modelo OpenAI Whisper '{model_size}' no seu Mac...")
    model = _get_openai_whisper_model(model_size)

    if progress_cb:
        progress_cb(40.0, f"Transcrevendo áudio com timestamps palavra por palavra ({model_size})...")

    result = model.transcribe(
        str(audio_path),
        language=lang,
        word_timestamps=True,
        fp16=False,
        verbose=False,
    )

    words: List[Dict[str, Any]] = []
    for seg in result.get("segments") or []:
        seg_words = seg.get("words") or []
        if seg_words:
            for w in seg_words:
                w_text = str(w.get("word") or "").strip()
                if not w_text:
                    continue
                s_ms = max(0, int(round(float(w.get("start", 0.0)) * 1000)))
                e_ms = max(s_ms + 40, int(round(float(w.get("end", 0.0)) * 1000)))
                words.append({
                    "text": w_text,
                    "start": s_ms,
                    "end": e_ms,
                    "confidence": round(float(w.get("probability", 0.9)), 3),
                })
        else:
            tokens = str(seg.get("text") or "").strip().split()
            if tokens:
                s_ms = int(round(float(seg.get("start", 0.0)) * 1000))
                e_ms = max(s_ms + 100, int(round(float(seg.get("end", 0.0)) * 1000)))
                step = max(40, (e_ms - s_ms) // len(tokens))
                for idx, tok in enumerate(tokens):
                    ws = s_ms + idx * step
                    we = e_ms if idx == len(tokens) - 1 else ws + step
                    words.append({"text": tok, "start": ws, "end": we, "confidence": 0.85})

    if audio_path != video_path and audio_path.exists():
        audio_path.unlink(missing_ok=True)

    lines = format_words_into_analysis_lines(words)
    formatted_transcript = "\n".join(
        f"[{ln['start_time']} - {ln['end_time']}] {ln['text']}" for ln in lines
    )

    payload = {
        "words": words,
        "lines": lines,
        "text": " ".join(w["text"] for w in words),
        "formatted_transcript": formatted_transcript,
        "language_code": str(result.get("language") or lang or "pt"),
        "provider": f"openai-whisper:{model_size}",
    }
    save_cached_transcript(video_path, payload)
    if progress_cb:
        progress_cb(100.0, f"Transcrição Whisper concluída ({len(words)} palavras sincronizadas)!")
    return payload
