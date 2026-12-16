"""Utilitários de mídia, FFmpeg embutido, divisão inteligente de textos longos e codificação."""

from __future__ import annotations

import math
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import imageio_ffmpeg
import numpy as np
import soundfile as sf

from .config import BIN_DIR

_FFMPEG_EXE: Optional[str] = None


def get_ffmpeg_exe() -> str:
    """Localiza o FFmpeg do sistema ou cria link para o binário nativo do imageio-ffmpeg."""
    global _FFMPEG_EXE
    if _FFMPEG_EXE and Path(_FFMPEG_EXE).exists():
        return _FFMPEG_EXE

    BIN_DIR.mkdir(parents=True, exist_ok=True)
    path_env = os.environ.get("PATH", "")
    if str(BIN_DIR) not in path_env:
        os.environ["PATH"] = f"{BIN_DIR}:{path_env}"

    for candidate in ("/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"):
        if Path(candidate).exists():
            _FFMPEG_EXE = candidate
            return candidate

    sys_ff = shutil.which("ffmpeg")
    if sys_ff and Path(sys_ff).exists():
        _FFMPEG_EXE = sys_ff
        return sys_ff

    raw_exe = imageio_ffmpeg.get_ffmpeg_exe()
    symlink = BIN_DIR / "ffmpeg"
    try:
        if symlink.exists() or symlink.is_symlink():
            if symlink.resolve() != Path(raw_exe).resolve():
                symlink.unlink()
        if not symlink.exists():
            os.symlink(raw_exe, symlink)
        _FFMPEG_EXE = str(symlink)
    except OSError:
        _FFMPEG_EXE = raw_exe
    return _FFMPEG_EXE


def run_ffmpeg(args: List[str], timeout: int = 1800) -> subprocess.CompletedProcess:
    cmd = [get_ffmpeg_exe(), "-hide_banner", "-nostdin", *args]
    return subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)


def probe_audio_duration(audio_path: Path) -> float:
    """Retorna a duração exata de um arquivo de áudio em segundos."""
    try:
        info = sf.info(str(audio_path))
        if info.duration > 0:
            return float(info.duration)
    except Exception:
        pass

    res = run_ffmpeg(["-i", str(audio_path)], timeout=20)
    txt = (res.stderr or "") + "\n" + (res.stdout or "")
    m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", txt)
    if m:
        return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3))
    return 0.0


def normalize_voice_sample(input_path: Path, output_wav: Path) -> float:
    """
    Converte qualquer formato de áudio (MP3, WAV, M4A, WEBM, OGG) em WAV mono 24kHz 16-bit limpo,
    removendo silêncios longos nas pontas e normalizando volume para clonagem limpa.
    """
    output_wav.parent.mkdir(parents=True, exist_ok=True)
    res = run_ffmpeg(
        [
            "-y",
            "-i",
            str(input_path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            "24000",
            "-af",
            "highpass=f=70,lowpass=f=11000,silenceremove=start_periods=1:start_silence=0.15:start_threshold=-45dB,loudnorm=I=-16:TP=-1.5:LRA=11",
            "-c:a",
            "pcm_s16le",
            str(output_wav),
        ],
        timeout=120,
    )
    if res.returncode != 0 or not output_wav.exists():
        # Fallback sem filtros caso o áudio seja muito curto
        res2 = run_ffmpeg(
            [
                "-y",
                "-i",
                str(input_path),
                "-vn",
                "-ac",
                "1",
                "-ar",
                "24000",
                "-c:a",
                "pcm_s16le",
                str(output_wav),
            ],
            timeout=120,
        )
        if res2.returncode != 0 or not output_wav.exists():
            raise RuntimeError(f"Falha ao processar o arquivo de áudio: {res2.stderr[-300:]}")
    return probe_audio_duration(output_wav)


def probe_video(video_path: Path) -> Dict[str, Any]:
    """Extrai resolução, duração e FPS de um vídeo MP4/MOV/WEBM."""
    width, height, duration, fps = 1920, 1080, 0.0, 30.0
    res = run_ffmpeg(["-i", str(video_path)], timeout=30)
    txt = (res.stderr or "") + "\n" + (res.stdout or "")

    dur_m = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", txt)
    if dur_m:
        duration = int(dur_m.group(1)) * 3600 + int(dur_m.group(2)) * 60 + float(dur_m.group(3))

    vid_m = re.search(r"Stream #\d+:\d+.*Video:.*?,\s*(\d{2,5})x(\d{2,5})", txt)
    if vid_m:
        width = int(vid_m.group(1))
        height = int(vid_m.group(2))

    fps_m = re.search(r"(\d+(?:\.\d+)?)\s*fps", txt)
    if fps_m:
        fps = float(fps_m.group(1))

    cap = cv2.VideoCapture(str(video_path))
    if cap.isOpened():
        cw = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
        ch = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
        cfps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
        cframes = float(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0.0)
        if cw > 0 and ch > 0:
            width, height = cw, ch
        if cfps > 0:
            fps = cfps
        if duration <= 0 and cfps > 0 and cframes > 0:
            duration = cframes / cfps
        cap.release()

    fps = min(60.0, max(15.0, fps if fps > 0 else 30.0))
    return {
        "width": width,
        "height": height,
        "duration": round(max(0.1, duration), 2),
        "fps": round(fps, 2),
    }


def normalize_avatar_video(input_path: Path, output_mp4: Path, thumb_jpg: Path) -> Dict[str, Any]:
    """
    Padroniza o vídeo base (MP4/MOV/WEBM) respeitando orientação original (rotação de celular),
    garantindo codec H.264 compatível com navegador e extraindo miniatura.
    """
    output_mp4.parent.mkdir(parents=True, exist_ok=True)
    thumb_jpg.parent.mkdir(parents=True, exist_ok=True)

    res = run_ffmpeg(
        [
            "-y",
            "-i",
            str(input_path),
            "-vf",
            "scale='min(1920,iw)':'min(1920,ih)':force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=30",
            "-c:v",
            "libx264",
            "-preset",
            "fast",
            "-crf",
            "18",
            "-pix_fmt",
            "yuv420p",
            "-movflags",
            "+faststart",
            "-c:a",
            "aac",
            "-b:a",
            "160k",
            str(output_mp4),
        ],
        timeout=600,
    )
    if res.returncode != 0 or not output_mp4.exists():
        raise RuntimeError(f"Não foi possível converter o vídeo enviado: {res.stderr[-350:]}")

    info = probe_video(output_mp4)
    ts = min(1.0, max(0.0, info["duration"] * 0.25))
    run_ffmpeg(
        [
            "-y",
            "-ss",
            f"{ts:.2f}",
            "-i",
            str(output_mp4),
            "-frames:v",
            "1",
            "-vf",
            "scale=480:-2",
            "-q:v",
            "3",
            str(thumb_jpg),
        ],
        timeout=30,
    )
    return info


def split_text_smart(text: str, max_chars: int = 240) -> List[Tuple[str, bool]]:
    """
    Divide textos curtos ou roteiros longos (10 a 60+ min) em blocos naturais,
    respeitando parágrafos e pontuação.
    Retorna lista de tuplas: (trecho_limpo, fim_de_paragrafo).
    """
    cleaned = re.sub(r"\r\n?", "\n", text).strip()
    if not cleaned:
        return []

    raw_paragraphs = [p.strip() for p in re.split(r"\n\s*\n+", cleaned) if p.strip()]
    chunks: List[Tuple[str, bool]] = []

    for para in raw_paragraphs:
        para_single_line = re.sub(r"\s+", " ", para).strip()
        if len(para_single_line) <= max_chars:
            chunks.append((para_single_line, True))
            continue

        # Divide por fim de frase (. ! ? ; :) mantendo a pontuação
        sentences = re.split(r"(?<=[.!?;:])\s+", para_single_line)
        para_chunks: List[str] = []
        current = ""

        for sent in sentences:
            sent = sent.strip()
            if not sent:
                continue
            if len(sent) <= max_chars:
                if not current:
                    current = sent
                elif len(current) + 1 + len(sent) <= max_chars:
                    current = f"{current} {sent}"
                else:
                    para_chunks.append(current)
                    current = sent
            else:
                # Frase muito longa: divide em vírgulas ou espaços
                if current:
                    para_chunks.append(current)
                    current = ""
                clauses = re.split(r"(?<=,)\s+", sent)
                sub_cur = ""
                for cl in clauses:
                    if len(cl) <= max_chars:
                        if not sub_cur:
                            sub_cur = cl
                        elif len(sub_cur) + 1 + len(cl) <= max_chars:
                            sub_cur = f"{sub_cur} {cl}"
                        else:
                            para_chunks.append(sub_cur)
                            sub_cur = cl
                    else:
                        if sub_cur:
                            para_chunks.append(sub_cur)
                            sub_cur = ""
                        words = cl.split(" ")
                        w_cur = ""
                        for w in words:
                            if not w_cur:
                                w_cur = w
                            elif len(w_cur) + 1 + len(w) <= max_chars:
                                w_cur = f"{w_cur} {w}"
                            else:
                                para_chunks.append(w_cur)
                                w_cur = w
                        if w_cur:
                            sub_cur = w_cur
                if sub_cur:
                    current = sub_cur

        if current:
            para_chunks.append(current)

        for idx, c in enumerate(para_chunks):
            is_last_in_para = idx == (len(para_chunks) - 1)
            chunks.append((c, is_last_in_para))

    return chunks


def _build_atempo_chain(speed: float) -> str:
    """Constrói filtro atempo do FFmpeg preservando o timbre original."""
    s = max(0.5, min(2.0, float(speed)))
    if abs(s - 1.0) < 0.01:
        return ""
    return f"atempo={s:.3f}"


def stitch_audio_chunks_to_outputs(
    chunk_files: List[Tuple[Path, bool]],
    output_wav: Path,
    output_mp3: Path,
    speed: float = 1.0,
    sentence_pause_sec: float = 0.16,
    paragraph_pause_sec: float = 0.52,
    sample_rate: int = 24000,
) -> float:
    """
    Une todas as partes geradas com pausas naturais suaves entre frases e parágrafos,
    aplica controle de velocidade sem distorcer o pitch e exporta WAV + MP3 em /output.
    """
    arrays: List[np.ndarray] = []
    sent_silence = np.zeros(int(sample_rate * sentence_pause_sec), dtype=np.float32)
    para_silence = np.zeros(int(sample_rate * paragraph_pause_sec), dtype=np.float32)

    for idx, (wav_path, is_para_end) in enumerate(chunk_files):
        data, sr = sf.read(str(wav_path), dtype="float32", always_2d=False)
        if data.ndim > 1:
            data = np.mean(data, axis=1)
        if sr != sample_rate:
            # Reamostragem linear rápida e limpa
            duration = len(data) / float(sr)
            target_len = max(1, int(round(duration * sample_rate)))
            x_old = np.linspace(0.0, 1.0, num=len(data), endpoint=False)
            x_new = np.linspace(0.0, 1.0, num=target_len, endpoint=False)
            data = np.interp(x_new, x_old, data).astype(np.float32)

        # Remove silêncio excessivo nas bordas de cada bloco para fluxo natural
        abs_env = np.abs(data)
        active = np.where(abs_env > 0.004)[0]
        if len(active) > 10:
            pad = int(0.03 * sample_rate)
            start = max(0, int(active[0]) - pad)
            end = min(len(data), int(active[-1]) + pad)
            data = data[start:end]

        # Micro fade-in/out de 8ms para evitar cliques entre blocos
        fade_len = min(int(0.008 * sample_rate), len(data) // 4)
        if fade_len > 2:
            fade_in = np.linspace(0.0, 1.0, fade_len, dtype=np.float32)
            fade_out = np.linspace(1.0, 0.0, fade_len, dtype=np.float32)
            data[:fade_len] *= fade_in
            data[-fade_len:] *= fade_out

        arrays.append(data)
        if idx < len(chunk_files) - 1:
            arrays.append(para_silence if is_para_end else sent_silence)

    if not arrays:
        raise RuntimeError("Nenhum bloco de áudio foi gerado.")

    combined = np.concatenate(arrays)
    peak = float(np.max(np.abs(combined)) or 1.0)
    if peak > 0:
        combined = (combined / peak) * 0.90

    raw_joined = output_wav.parent / f".tmp_raw_{output_wav.stem}.wav"
    output_wav.parent.mkdir(parents=True, exist_ok=True)
    sf.write(str(raw_joined), combined, sample_rate, subtype="PCM_16")

    try:
        af_parts = []
        atempo = _build_atempo_chain(speed)
        if atempo:
            af_parts.append(atempo)
        af_parts.append("loudnorm=I=-16:TP=-1.5:LRA=11")
        af_filter = ",".join(af_parts)

        res_wav = run_ffmpeg(
            [
                "-y",
                "-i",
                str(raw_joined),
                "-af",
                af_filter,
                "-ar",
                "44100",
                "-ac",
                "1",
                "-c:a",
                "pcm_s16le",
                str(output_wav),
            ],
            timeout=600,
        )
        if res_wav.returncode != 0 or not output_wav.exists():
            shutil.copyfile(raw_joined, output_wav)

        res_mp3 = run_ffmpeg(
            [
                "-y",
                "-i",
                str(output_wav),
                "-c:a",
                "libmp3lame",
                "-b:a",
                "192k",
                str(output_mp3),
            ],
            timeout=600,
        )
        if res_mp3.returncode != 0:
            raise RuntimeError(f"Erro ao exportar MP3: {res_mp3.stderr[-250:]}")
    finally:
        raw_joined.unlink(missing_ok=True)

    return probe_audio_duration(output_wav)


def convert_uploaded_audio_to_wav_mp3(input_path: Path, output_wav: Path, output_mp3: Path) -> float:
    """Garante versão WAV e MP3 de um áudio enviado pelo usuário na Aba 3."""
    output_wav.parent.mkdir(parents=True, exist_ok=True)
    res1 = run_ffmpeg(
        [
            "-y",
            "-i",
            str(input_path),
            "-vn",
            "-ar",
            "44100",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(output_wav),
        ],
        timeout=180,
    )
    if res1.returncode != 0:
        raise RuntimeError("Não foi possível ler o áudio enviado.")
    run_ffmpeg(
        [
            "-y",
            "-i",
            str(output_wav),
            "-c:a",
            "libmp3lame",
            "-b:a",
            "192k",
            str(output_mp3),
        ],
        timeout=180,
    )
    return probe_audio_duration(output_wav)


def target_1080p_dimensions(width: int, height: int) -> Tuple[int, int]:
    """Calcula resolução 1080p mantendo proporção original (paisagem, retrato ou quadrado)."""
    aspect = width / max(1.0, float(height))
    if aspect >= 1.15:
        out_h = 1080
        out_w = int(round(out_h * aspect))
    elif aspect <= 0.87:
        out_w = 1080
        out_h = int(round(out_w / aspect))
    else:
        out_w, out_h = 1080, 1080
    out_w = out_w if out_w % 2 == 0 else out_w + 1
    out_h = out_h if out_h % 2 == 0 else out_h + 1
    return out_w, out_h
