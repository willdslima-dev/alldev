"""Motor de Clonagem de Voz (Modo Local Leve CPU / XTTS v2 + Modo API ElevenLabs / Fish Audio)."""

from __future__ import annotations

import asyncio
import json
import math
import os
import subprocess
import time
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import edge_tts
import httpx
import numpy as np
import ormsgpack
import scipy.ndimage
import scipy.signal
import soundfile as sf
import soxr

from .config import MODELS_DIR, OUTPUT_DIR, TEMP_DIR, load_settings
from .db import update_voice_remote_ids
from .media_utils import run_ffmpeg, split_text_smart, stitch_audio_chunks_to_outputs

os.environ["COQUI_TOS_AGREED"] = "1"

_XTTS_MODEL: Any = None
_XTTS_UNAVAILABLE_REASON: Optional[str] = None
_VOICE_ACOUSTIC_CACHE: Dict[str, Dict[str, Any]] = {}

ProgressCallback = Callable[[int, str, str], None]


def _load_mono_wav(path: Path, target_sr: int = 24000) -> Tuple[np.ndarray, int]:
    y, sr = sf.read(str(path), dtype="float32", always_2d=False)
    if y.ndim > 1:
        y = np.mean(y, axis=1).astype(np.float32)
    if sr != target_sr and len(y) > 0:
        y = soxr.resample(y, sr, target_sr).astype(np.float32)
    return y, target_sr


def _estimate_median_f0(y: np.ndarray, sr: int = 24000) -> Optional[float]:
    """Estima frequência fundamental mediana (F0 em Hz) por autocorrelação em quadros com voz."""
    frame_len = 1024
    hop = 256
    if len(y) < frame_len * 2:
        return None

    min_lag = max(1, int(sr / 330.0))
    max_lag = min(frame_len - 2, int(sr / 70.0))
    energies: List[float] = []
    frames: List[np.ndarray] = []

    for start in range(0, len(y) - frame_len, hop):
        seg = y[start : start + frame_len]
        rms = float(np.sqrt(np.mean(seg * seg) + 1e-12))
        energies.append(rms)
        frames.append(seg)

    if not energies:
        return None

    thresh = max(0.012, float(np.percentile(energies, 40)))
    win = np.hanning(frame_len).astype(np.float32)
    f0_vals: List[float] = []

    for seg, rms in zip(frames, energies):
        if rms < thresh:
            continue
        wseg = (seg - np.mean(seg)) * win
        spec = np.fft.rfft(wseg, n=frame_len * 2)
        acf = np.fft.irfft(spec * np.conj(spec))[:frame_len]
        if acf[0] <= 1e-8:
            continue
        acf = acf / acf[0]
        sub = acf[min_lag:max_lag]
        if len(sub) < 3:
            continue
        peak_idx = int(np.argmax(sub)) + min_lag
        if acf[peak_idx] >= 0.32:
            f0_vals.append(float(sr) / float(peak_idx))

    if len(f0_vals) < 4:
        return None
    return float(np.median(f0_vals))


def _pitch_shift_preserve_tempo(y: np.ndarray, sr: int, semitones: float, tmp_dir: Path) -> np.ndarray:
    """Ajusta pitch em semitons preservando velocidade de fala com alta fidelidade via FFmpeg."""
    if abs(semitones) < 0.22 or len(y) < 1200:
        return y
    ratio = 2.0 ** (semitones / 12.0)
    ratio = max(0.75, min(1.33, ratio))
    in_w = tmp_dir / f".ps_in_{uuid.uuid4().hex[:6]}.wav"
    out_w = tmp_dir / f".ps_out_{uuid.uuid4().hex[:6]}.wav"
    try:
        sf.write(str(in_w), y, sr, subtype="PCM_16")
        af = f"asetrate={int(round(sr * ratio))},aresample={sr},atempo={1.0 / ratio:.4f}"
        res = run_ffmpeg(["-y", "-i", str(in_w), "-af", af, "-ar", str(sr), "-ac", "1", str(out_w)], timeout=45)
        if res.returncode == 0 and out_w.exists():
            shifted, _ = _load_mono_wav(out_w, target_sr=sr)
            return shifted
    except Exception:
        pass
    finally:
        in_w.unlink(missing_ok=True)
        out_w.unlink(missing_ok=True)
    return y


def analyze_voice_profile(sample_wav: Path) -> Dict[str, Any]:
    """
    Extrai assinatura acústica da voz do usuário:
    - Frequência fundamental mediana (F0 em Hz) nos trechos com fala ativa
    - Envelope espectral médio suavizado (curva de timbre vocal)
    - Seleção automática da base fonética PT-BR mais próxima
    """
    cache_key = f"{sample_wav}:{sample_wav.stat().st_mtime_ns if sample_wav.exists() else 0}"
    if cache_key in _VOICE_ACOUSTIC_CACHE:
        return _VOICE_ACOUSTIC_CACHE[cache_key]

    y, sr = _load_mono_wav(sample_wav, target_sr=24000)
    if len(y) < 2400:
        profile = {
            "f0_hz": 135.0,
            "gender_hint": "male",
            "edge_voice": "pt-BR-AntonioNeural",
            "mac_voice": "Eddy",
            "psd_db": None,
        }
        _VOICE_ACOUSTIC_CACHE[cache_key] = profile
        return profile

    est_f0 = _estimate_median_f0(y, sr=sr)
    median_f0 = max(78.0, min(285.0, est_f0 if est_f0 is not None else 135.0))

    # Envelope espectral médio em STFT (513 bins para nperseg=1024)
    _, _, Zxx = scipy.signal.stft(y, fs=sr, nperseg=1024, noverlap=768)
    stft_mag = np.abs(Zxx)
    frame_energy = np.mean(stft_mag, axis=0)
    voiced_cols = frame_energy >= max(1e-4, float(np.percentile(frame_energy, 35)))
    mean_spec = np.mean(stft_mag[:, voiced_cols], axis=1) if np.any(voiced_cols) else np.mean(stft_mag, axis=1)

    spec_db = 20.0 * np.log10(np.maximum(mean_spec, 1e-6))
    smooth_db = scipy.ndimage.gaussian_filter1d(spec_db, sigma=6.0)

    if median_f0 < 162.0:
        gender_hint = "male"
        edge_voice = "pt-BR-AntonioNeural"
        mac_voice = "Eddy"
    elif median_f0 <= 208.0:
        gender_hint = "female_warm"
        edge_voice = "pt-BR-ThalitaMultilingualNeural"
        mac_voice = "Luciana"
    else:
        gender_hint = "female_bright"
        edge_voice = "pt-BR-FranciscaNeural"
        mac_voice = "Luciana"

    profile = {
        "f0_hz": round(median_f0, 2),
        "gender_hint": gender_hint,
        "edge_voice": edge_voice,
        "mac_voice": mac_voice,
        "psd_db": smooth_db,
    }
    _VOICE_ACOUSTIC_CACHE[cache_key] = profile
    return profile


def _apply_timbre_transfer(raw_wav: Path, out_wav: Path, voice_sig: Dict[str, Any]) -> None:
    """
    Adapta o áudio sintetizado ao pitch fundamental (F0) e ao envelope espectral
    de ressonância vocal da voz de referência gravada pelo usuário.
    """
    y, sr = _load_mono_wav(raw_wav, target_sr=24000)
    if len(y) < 1200:
        sf.write(str(out_wav), y, 24000, subtype="PCM_16")
        return

    # 1. Ajuste fino de Pitch (F0)
    src_f0 = _estimate_median_f0(y, sr=sr)
    target_f0 = float(voice_sig.get("f0_hz", 135.0))
    if src_f0 is not None:
        semitones = 12.0 * math.log2(max(70.0, target_f0) / max(70.0, src_f0))
        semitones = max(-4.2, min(4.2, semitones))
        y = _pitch_shift_preserve_tempo(y, sr, semitones, out_wav.parent)

    # 2. Transferência suave de envelope espectral (timbre/formantes médios)
    ref_db = voice_sig.get("psd_db")
    if ref_db is not None and len(y) >= 1024:
        freqs, _, Zxx = scipy.signal.stft(y, fs=sr, nperseg=1024, noverlap=768)
        mag = np.abs(Zxx)
        phase = np.angle(Zxx)
        col_energy = np.mean(mag, axis=0)
        vcols = col_energy >= max(1e-4, float(np.percentile(col_energy, 35)))
        src_mean = np.mean(mag[:, vcols], axis=1) if np.any(vcols) else np.mean(mag, axis=1)
        src_db = scipy.ndimage.gaussian_filter1d(20.0 * np.log10(np.maximum(src_mean, 1e-6)), sigma=6.0)

        diff_db = (ref_db - np.mean(ref_db)) - (src_db - np.mean(src_db))
        diff_db = scipy.ndimage.gaussian_filter1d(diff_db, sigma=8.0)
        band_weight = np.clip((freqs - 80.0) / 120.0, 0.0, 1.0) * np.clip((9000.0 - freqs) / 2000.0, 0.0, 1.0)
        eq_db = np.clip(diff_db * 0.50 * band_weight, -5.5, 5.5)
        gain = (10.0 ** (eq_db / 20.0))[:, None]

        Z_matched = (mag * gain) * np.exp(1j * phase)
        _, y_rec = scipy.signal.istft(Z_matched, fs=sr, nperseg=1024, noverlap=768)
        y = y_rec[: len(y)].astype(np.float32)

    peak = float(np.max(np.abs(y)) or 1.0)
    if peak > 0:
        y = (y / peak) * 0.92
    sf.write(str(out_wav), y.astype(np.float32), 24000, subtype="PCM_16")


def _try_load_xtts() -> Optional[Any]:
    """Carrega Coqui XTTS v2 localmente caso disponível na máquina/rede."""
    global _XTTS_MODEL, _XTTS_UNAVAILABLE_REASON
    if _XTTS_MODEL is not None:
        return _XTTS_MODEL
    if _XTTS_UNAVAILABLE_REASON is not None:
        return None

    try:
        # Verifica se os pesos já estão em cache local ou se o HuggingFace está acessível
        local_tts_cache = Path.home() / "Library" / "Application Support" / "tts" / "tts_models--multilingual--multi-dataset--xtts_v2"
        linux_tts_cache = Path.home() / ".local" / "share" / "tts" / "tts_models--multilingual--multi-dataset--xtts_v2"
        has_local_weights = (local_tts_cache / "model.pth").exists() or (linux_tts_cache / "model.pth").exists()

        if not has_local_weights:
            resp = httpx.head(
                "https://huggingface.co/coqui/XTTS-v2/resolve/main/config.json",
                follow_redirects=True,
                timeout=6.0,
            )
            if resp.status_code >= 400:
                _XTTS_UNAVAILABLE_REASON = f"Repositório HuggingFace bloqueado na rede atual (HTTP {resp.status_code})"
                return None

        import torch
        from TTS.api import TTS

        device = "cuda" if torch.cuda.is_available() else "cpu"
        _XTTS_MODEL = TTS("tts_models/multilingual/multi-dataset/xtts_v2").to(device)
        return _XTTS_MODEL
    except Exception as exc:
        _XTTS_UNAVAILABLE_REASON = str(exc)
        return None


async def _edge_tts_to_file(text: str, voice_name: str, out_mp3: Path) -> None:
    comm = edge_tts.Communicate(text=text, voice=voice_name)
    await comm.save(str(out_mp3))


def _synthesize_chunk_local_light(text: str, voice_sig: Dict[str, Any], out_wav: Path) -> None:
    """Sintetiza trecho em PT-BR neural + adaptação acústica do timbre da voz clonada."""
    raw_mp3 = out_wav.parent / f".raw_{out_wav.stem}.mp3"
    raw_base_wav = out_wav.parent / f".base_{out_wav.stem}.wav"
    try:
        used_edge = False
        try:
            asyncio.run(_edge_tts_to_file(text, voice_sig["edge_voice"], raw_mp3))
            if raw_mp3.exists() and raw_mp3.stat().st_size > 200:
                res = run_ffmpeg(
                    ["-y", "-i", str(raw_mp3), "-ar", "24000", "-ac", "1", str(raw_base_wav)],
                    timeout=45,
                )
                used_edge = res.returncode == 0 and raw_base_wav.exists()
        except Exception:
            used_edge = False

        if not used_edge:
            # Fallback 100% offline usando sintetizador nativo PT-BR do macOS
            aiff_tmp = out_wav.parent / f".mac_{out_wav.stem}.aiff"
            try:
                subprocess.run(
                    ["say", "-v", voice_sig.get("mac_voice", "Luciana"), "-o", str(aiff_tmp), text],
                    check=True,
                    timeout=60,
                )
                run_ffmpeg(
                    ["-y", "-i", str(aiff_tmp), "-ar", "24000", "-ac", "1", str(raw_base_wav)],
                    timeout=45,
                )
            finally:
                aiff_tmp.unlink(missing_ok=True)

        _apply_timbre_transfer(raw_base_wav, out_wav, voice_sig)
    finally:
        raw_mp3.unlink(missing_ok=True)
        raw_base_wav.unlink(missing_ok=True)


def _ensure_elevenlabs_cloned_voice(voice_row: Dict[str, Any], api_key: str) -> str:
    """Cria ou reutiliza o clone instantâneo de voz na ElevenLabs automaticamente."""
    existing = (voice_row.get("elevenlabs_voice_id") or "").strip()
    headers = {"xi-api-key": api_key}

    if existing:
        chk = httpx.get(f"https://api.elevenlabs.io/v1/voices/{existing}", headers=headers, timeout=15.0)
        if chk.status_code == 200:
            return existing

    sample_path = Path(voice_row["sample_wav"])
    with open(sample_path, "rb") as f:
        files = [("files", (sample_path.name, f, "audio/wav"))]
        data = {
            "name": f"EstudioClone - {voice_row['name']}",
            "description": "Perfil de voz criado automaticamente pelo Estúdio Clone",
        }
        resp = httpx.post(
            "https://api.elevenlabs.io/v1/voices/add",
            headers=headers,
            data=data,
            files=files,
            timeout=90.0,
        )

    if resp.status_code >= 400:
        detail = resp.text[:250]
        raise RuntimeError(
            f"Erro na ElevenLabs ao clonar voz (HTTP {resp.status_code}): verifique se sua chave é válida "
            f"e possui permissão de Instant Voice Cloning. Detalhe: {detail}"
        )

    new_id = resp.json().get("voice_id", "")
    if not new_id:
        raise RuntimeError("A ElevenLabs não retornou um voice_id válido.")
    update_voice_remote_ids(voice_row["id"], elevenlabs_voice_id=new_id)
    voice_row["elevenlabs_voice_id"] = new_id
    return new_id


def _synthesize_chunk_elevenlabs(text: str, el_voice_id: str, api_key: str, out_wav: Path) -> None:
    mp3_tmp = out_wav.parent / f".el_{out_wav.stem}.mp3"
    headers = {
        "xi-api-key": api_key,
        "Content-Type": "application/json",
        "Accept": "audio/mpeg",
    }
    payload = {
        "text": text,
        "model_id": "eleven_multilingual_v2",
        "voice_settings": {
            "stability": 0.50,
            "similarity_boost": 0.85,
            "style": 0.12,
            "use_speaker_boost": True,
        },
    }
    try:
        resp = httpx.post(
            f"https://api.elevenlabs.io/v1/text-to-speech/{el_voice_id}?output_format=mp3_44100_128",
            headers=headers,
            json=payload,
            timeout=90.0,
        )
        if resp.status_code >= 400:
            raise RuntimeError(f"Erro ElevenLabs TTS (HTTP {resp.status_code}): {resp.text[:220]}")
        mp3_tmp.write_bytes(resp.content)
        res = run_ffmpeg(["-y", "-i", str(mp3_tmp), "-ar", "24000", "-ac", "1", str(out_wav)], timeout=45)
        if res.returncode != 0:
            raise RuntimeError("Falha ao decodificar áudio retornado pela ElevenLabs.")
    finally:
        mp3_tmp.unlink(missing_ok=True)


def _synthesize_chunk_fishaudio(
    text: str,
    sample_wav: Path,
    api_key: str,
    model_id: str,
    out_wav: Path,
) -> None:
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/msgpack",
        "model": "s1",
    }
    payload: Dict[str, Any] = {
        "text": text,
        "format": "wav",
        "normalize": True,
        "latency": "normal",
    }
    if model_id:
        payload["reference_id"] = model_id
    else:
        ref_bytes = sample_wav.read_bytes()
        payload["references"] = [{"audio": ref_bytes, "text": ""}]

    body = ormsgpack.packb(payload)
    resp = httpx.post(
        "https://api.fish.audio/v1/tts",
        headers=headers,
        content=body,
        timeout=120.0,
    )
    if resp.status_code >= 400:
        raise RuntimeError(f"Erro Fish Audio TTS (HTTP {resp.status_code}): {resp.text[:240]}")

    raw_tmp = out_wav.parent / f".fish_{out_wav.stem}.wav"
    try:
        raw_tmp.write_bytes(resp.content)
        res = run_ffmpeg(["-y", "-i", str(raw_tmp), "-ar", "24000", "-ac", "1", str(out_wav)], timeout=45)
        if res.returncode != 0:
            raise RuntimeError("Falha ao converter áudio retornado pelo Fish Audio.")
    finally:
        raw_tmp.unlink(missing_ok=True)


def generate_cloned_narration(
    voice_row: Dict[str, Any],
    text: str,
    speed: float = 1.0,
    output_stem: Optional[str] = None,
    on_progress: Optional[ProgressCallback] = None,
    progress_range: Tuple[int, int] = (5, 95),
    stage_prefix: str = "",
) -> Dict[str, Any]:
    """
    Gera narração completa (curta ou longa de 10–60+ min) dividindo automaticamente em blocos,
    sintetizando no motor ativo (Modo Local ou Modo API) e unindo com pausas naturais.
    """
    settings = load_settings()
    mode = settings.get("EXECUTION_MODE", "local")
    sample_wav = Path(voice_row["sample_wav"])
    if not sample_wav.exists():
        raise RuntimeError("O arquivo de referência deste perfil de voz não foi encontrado.")

    max_chars = 220 if mode == "local" else 380
    chunks = split_text_smart(text, max_chars=max_chars)
    if not chunks:
        raise RuntimeError("Digite ou cole um texto válido para gerar a narração.")

    p_start, p_end = progress_range
    p_span = max(5, p_end - p_start)

    def report(pct_local: float, msg: str, detail: str = "") -> None:
        if on_progress:
            overall = int(round(p_start + (pct_local / 100.0) * p_span))
            full_stage = f"{stage_prefix}{msg}" if stage_prefix else msg
            on_progress(overall, full_stage, detail)

    work_dir = TEMP_DIR / f"tts_{uuid.uuid4().hex[:10]}"
    work_dir.mkdir(parents=True, exist_ok=True)

    engine_label = ""
    chunk_outputs: List[Tuple[Path, bool]] = []

    try:
        if mode == "api":
            provider = settings.get("API_VOICE_PROVIDER", "elevenlabs")
            if provider == "elevenlabs":
                api_key = settings.get("ELEVENLABS_API_KEY", "").strip()
                if not api_key:
                    raise RuntimeError(
                        "Chave da ElevenLabs não configurada. Cole sua chave na aba 'Histórico e Configurações' "
                        "ou alterne para o 'Modo Local Leve (CPU)'."
                    )
                report(4, "Sincronizando perfil de voz com ElevenLabs...", f"Voz: {voice_row['name']}")
                el_voice_id = _ensure_elevenlabs_cloned_voice(voice_row, api_key)
                engine_label = "API • ElevenLabs Multilingual v2"

                total = len(chunks)
                for i, (chunk_txt, is_para_end) in enumerate(chunks, start=1):
                    pct = 8 + (i - 1) / total * 80
                    report(pct, f"Gerando narração ({i}/{total} blocos)...", chunk_txt[:80])
                    c_wav = work_dir / f"chunk_{i:04d}.wav"
                    _synthesize_chunk_elevenlabs(chunk_txt, el_voice_id, api_key, c_wav)
                    chunk_outputs.append((c_wav, is_para_end))

            else:
                api_key = settings.get("FISH_AUDIO_API_KEY", "").strip()
                if not api_key:
                    raise RuntimeError(
                        "Chave da Fish Audio não configurada. Cole sua chave na aba 'Histórico e Configurações' "
                        "ou alterne para o 'Modo Local Leve (CPU)'."
                    )
                model_id = (
                    settings.get("FISH_AUDIO_MODEL_ID", "").strip()
                    or (voice_row.get("fishaudio_model_id") or "").strip()
                )
                engine_label = "API • Fish Audio S1"
                total = len(chunks)
                for i, (chunk_txt, is_para_end) in enumerate(chunks, start=1):
                    pct = 8 + (i - 1) / total * 80
                    report(pct, f"Gerando narração ({i}/{total} blocos)...", chunk_txt[:80])
                    c_wav = work_dir / f"chunk_{i:04d}.wav"
                    _synthesize_chunk_fishaudio(chunk_txt, sample_wav, api_key, model_id, c_wav)
                    chunk_outputs.append((c_wav, is_para_end))

        else:
            local_pref = settings.get("LOCAL_VOICE_ENGINE", "xtts")
            xtts = None
            if local_pref == "xtts":
                report(4, "Preparando motor de voz local...", "Verificando XTTS v2 / CPU")
                xtts = _try_load_xtts()

            if xtts is not None:
                engine_label = "Local • XTTS v2 (PT-BR)"
                total = len(chunks)
                for i, (chunk_txt, is_para_end) in enumerate(chunks, start=1):
                    pct = 8 + (i - 1) / total * 80
                    report(pct, f"Clonando voz localmente ({i}/{total} blocos)...", chunk_txt[:80])
                    c_wav = work_dir / f"chunk_{i:04d}.wav"
                    xtts.tts_to_file(
                        text=chunk_txt,
                        speaker_wav=str(sample_wav),
                        language="pt",
                        file_path=str(c_wav),
                    )
                    chunk_outputs.append((c_wav, is_para_end))
            else:
                report(5, "Analisando timbre e ressonância da sua voz...", f"Perfil: {voice_row['name']}")
                voice_sig = analyze_voice_profile(sample_wav)
                engine_label = "Local Leve CPU • Timbre Adaptado PT-BR"
                total = len(chunks)
                for i, (chunk_txt, is_para_end) in enumerate(chunks, start=1):
                    pct = 10 + (i - 1) / total * 78
                    report(pct, f"Gerando fala clonada ({i}/{total} partes)...", chunk_txt[:80])
                    c_wav = work_dir / f"chunk_{i:04d}.wav"
                    _synthesize_chunk_local_light(chunk_txt, voice_sig, c_wav)
                    chunk_outputs.append((c_wav, is_para_end))

        report(92, "Unindo blocos com pausas naturais e masterizando áudio...", "Exportando WAV e MP3")
        stem = output_stem or f"narracao_{int(time.time())}_{uuid.uuid4().hex[:6]}"
        out_wav = OUTPUT_DIR / f"{stem}.wav"
        out_mp3 = OUTPUT_DIR / f"{stem}.mp3"

        duration_sec = stitch_audio_chunks_to_outputs(
            chunk_files=chunk_outputs,
            output_wav=out_wav,
            output_mp3=out_mp3,
            speed=speed,
        )
        report(100, "Narração pronta!", f"Duração final: {duration_sec:.1f}s")

        return {
            "wav_file": out_wav.name,
            "mp3_file": out_mp3.name,
            "wav_path": out_wav,
            "mp3_path": out_mp3,
            "duration_sec": round(duration_sec, 2),
            "chunks_count": len(chunks),
            "engine_used": engine_label,
        }
    finally:
        for f in work_dir.glob("*"):
            f.unlink(missing_ok=True)
        try:
            work_dir.rmdir()
        except Exception:
            pass
