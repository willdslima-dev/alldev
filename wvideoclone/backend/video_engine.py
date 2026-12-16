"""Motor de Vídeo 1080p: Fundo Desfocado (MediaPipe), Loop Ping-Pong Suave e Lip-Sync (Local CPU + Sync Labs / HeyGen)."""

from __future__ import annotations

import math
import subprocess
import time
import uuid
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import cv2
import httpx
import mediapipe as mp
import numpy as np
import scipy.ndimage
import scipy.signal
import soundfile as sf
import soxr
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision

from .config import MODELS_DIR, OUTPUT_DIR, TEMP_DIR, load_settings
from .media_utils import get_ffmpeg_exe, probe_audio_duration, probe_video, run_ffmpeg, target_1080p_dimensions

ProgressCallback = Callable[[int, str, str], None]

SELFIE_MODEL_PATH = MODELS_DIR / "selfie_segmenter.tflite"
FACE_LANDMARKER_PATH = MODELS_DIR / "face_landmarker.task"


def _ensure_mediapipe_models() -> Tuple[bool, bool]:
    """Garante presença dos modelos leves do MediaPipe em data/models."""
    seg_ok = SELFIE_MODEL_PATH.exists() and SELFIE_MODEL_PATH.stat().st_size > 10_000
    face_ok = FACE_LANDMARKER_PATH.exists() and FACE_LANDMARKER_PATH.stat().st_size > 100_000

    if not seg_ok:
        try:
            r = httpx.get(
                "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite",
                follow_redirects=True,
                timeout=20.0,
            )
            if r.status_code == 200:
                SELFIE_MODEL_PATH.write_bytes(r.content)
                seg_ok = True
        except Exception:
            pass

    if not face_ok:
        try:
            r = httpx.get(
                "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task",
                follow_redirects=True,
                timeout=30.0,
            )
            if r.status_code == 200:
                FACE_LANDMARKER_PATH.write_bytes(r.content)
                face_ok = True
        except Exception:
            pass

    return seg_ok, face_ok


def _build_vignette_mask(width: int, height: int, strength: float = 0.24) -> np.ndarray:
    """Cria máscara de vinheta escura discreta (H, W, 1) em float32."""
    xs = np.linspace(-1.0, 1.0, width, dtype=np.float32)
    ys = np.linspace(-1.0, 1.0, height, dtype=np.float32)
    xv, yv = np.meshgrid(xs, ys)
    r2 = xv * xv + yv * yv
    vignette = np.clip(1.0 - strength * (r2 / 1.45), 0.65, 1.0)
    return vignette[:, :, None]


def _blur_params_for_intensity(intensity: str) -> Tuple[int, float]:
    level = (intensity or "medio").strip().lower()
    if level == "leve":
        return 25, 8.0
    if level == "forte":
        return 95, 32.0
    return 53, 17.0  # "medio"


def _compute_audio_articulatory_curves(audio_wav: Path, fps: float, total_frames: int) -> Tuple[np.ndarray, np.ndarray]:
    """
    Extrai curvas sílaba-a-sílaba sincronizadas com o FPS do vídeo:
    - jaw_open [0..1]: abertura labial/mandibular guiada pela energia vocal em 120Hz–4kHz
    - lip_wide [-1..1]: abertura horizontal (vogais abertas vs sons arredondados/fechados)
    """
    y, sr_orig = sf.read(str(audio_wav), dtype="float32", always_2d=False)
    if y.ndim > 1:
        y = np.mean(y, axis=1).astype(np.float32)
    sr = 16000
    if sr_orig != sr and len(y) > 0:
        y = soxr.resample(y, sr_orig, sr).astype(np.float32)

    if len(y) < 400 or total_frames <= 0:
        return np.zeros(max(1, total_frames), dtype=np.float32), np.zeros(max(1, total_frames), dtype=np.float32)

    hop = max(64, int(round(sr / fps)))
    nperseg = 1024
    noverlap = max(0, nperseg - hop)
    freqs, _, Zxx = scipy.signal.stft(y, fs=sr, nperseg=nperseg, noverlap=noverlap)
    S = np.abs(Zxx)

    vocal_band = (freqs >= 140) & (freqs <= 3800)
    high_formant = (freqs >= 1400) & (freqs <= 3600)
    low_formant = (freqs >= 180) & (freqs <= 750)

    energy = np.sqrt(np.mean(S[vocal_band, :] ** 2, axis=0) + 1e-10)
    noise_floor = float(np.percentile(energy, 18))
    p95 = max(noise_floor + 1e-4, float(np.percentile(energy, 96)))
    jaw = np.clip((energy - noise_floor * 1.15) / (p95 - noise_floor), 0.0, 1.0)
    # Curva não-linear para fechar completamente nos silêncios e abrir com naturalidade
    jaw = np.power(jaw, 0.82)
    jaw = scipy.ndimage.gaussian_filter1d(jaw, sigma=0.85)

    hi_e = np.mean(S[high_formant, :], axis=0) + 1e-6
    lo_e = np.mean(S[low_formant, :], axis=0) + 1e-6
    ratio = np.log10(hi_e / lo_e)
    ratio_norm = np.clip((ratio - np.median(ratio)) / (np.std(ratio) + 1e-4), -1.0, 1.0)
    wide = scipy.ndimage.gaussian_filter1d(ratio_norm, sigma=1.2) * jaw

    x_src = np.linspace(0.0, 1.0, num=len(jaw), endpoint=False)
    x_dst = np.linspace(0.0, 1.0, num=total_frames, endpoint=False)
    jaw_resampled = np.interp(x_dst, x_src, jaw).astype(np.float32)
    wide_resampled = np.interp(x_dst, x_src, wide).astype(np.float32)
    return jaw_resampled, wide_resampled


def _extract_mouth_geometry(landmarks: List[Any], width: int, height: int) -> Optional[Dict[str, float]]:
    """Extrai pontos-chave anatômicos dos lábios e queixo a partir dos 478 pontos do FaceLandmarker."""
    if not landmarks or len(landmarks) < 300:
        return None

    def pt(idx: int) -> Tuple[float, float]:
        lm = landmarks[idx]
        return float(lm.x * width), float(lm.y * height)

    left_c = pt(61)
    right_c = pt(291)
    up_in = pt(13)
    low_in = pt(14)
    up_out = pt(0)
    low_out = pt(17)
    chin = pt(152)

    mouth_w = math.hypot(right_c[0] - left_c[0], right_c[1] - left_c[1])
    if mouth_w < 12.0:
        return None

    cx = 0.5 * (left_c[0] + right_c[0])
    cy = 0.5 * (up_in[1] + low_in[1])
    natural_gap = max(0.0, low_in[1] - up_in[1])

    return {
        "cx": cx,
        "cy": cy,
        "mouth_w": mouth_w,
        "left_x": left_c[0],
        "left_y": left_c[1],
        "right_x": right_c[0],
        "right_y": right_c[1],
        "up_in_y": up_in[1],
        "low_in_y": low_in[1],
        "up_out_y": up_out[1],
        "low_out_y": low_out[1],
        "chin_y": chin[1],
        "natural_gap": natural_gap,
    }


def _apply_local_mouth_articulation(
    frame_bgr: np.ndarray,
    geom: Optional[Dict[str, float]],
    jaw_val: float,
    wide_val: float,
) -> np.ndarray:
    """
    Aplica deformação elástica local suave na região perioral/mandibular sincronizada ao áudio,
    mantendo pele, barba e iluminação 100% nítidas em 1080p.
    """
    if geom is None:
        return frame_bgr

    h, w = frame_bgr.shape[:2]
    mw = geom["mouth_w"]
    cx, cy = geom["cx"], geom["cy"]
    chin_y = geom["chin_y"]

    # ROI focada nos lábios + queixo com margem segura
    rx = int(mw * 1.15)
    ry_top = int(mw * 0.68)
    ry_bot = int(max(mw * 1.15, (chin_y - cy) * 1.25))

    x1 = max(0, int(round(cx - rx)))
    x2 = min(w, int(round(cx + rx)))
    y1 = max(0, int(round(cy - ry_top)))
    y2 = min(h, int(round(cy + ry_bot)))
    if (x2 - x1) < 24 or (y2 - y1) < 24:
        return frame_bgr

    roi = frame_bgr[y1:y2, x1:x2]
    rh, rw = roi.shape[:2]

    # Abertura alvo proporcional à largura da boca (~22% da largura em pico de vogal aberta)
    target_gap = jaw_val * (mw * 0.23)
    delta_gap = target_gap - geom["natural_gap"] * 0.65

    if abs(delta_gap) < 0.35 and abs(wide_val) < 0.05:
        return frame_bgr

    gx, gy = np.meshgrid(np.arange(rw, dtype=np.float32), np.arange(rh, dtype=np.float32))
    lcx = cx - x1
    lcy = cy - y1

    # Máscara elíptica suave que cai a zero nas bordas da ROI (zero costura visível!)
    nx = (gx - lcx) / max(1.0, rw * 0.46)
    ny_up = (gy - lcy) / max(1.0, ry_top * 0.85)
    ny_dn = (gy - lcy) / max(1.0, ry_bot * 0.90)
    ny = np.where(gy < lcy, ny_up, ny_dn)
    radial = np.clip(1.0 - (nx * nx + ny * ny), 0.0, 1.0)
    falloff = radial * radial * (3.0 - 2.0 * radial)  # smoothstep

    # Deslocamento vertical: lábio inferior + queixo descem mais, lábio superior sobe discretamente
    below_mask = np.clip((gy - lcy) / max(2.0, mw * 0.16), -1.0, 1.0)
    lower_weight = np.clip(0.5 + 0.5 * below_mask, 0.0, 1.0)
    upper_weight = 1.0 - lower_weight

    # Em cv2.remap, map_y = gy - dy move pixels para baixo quando dy > 0
    dy = (lower_weight * (delta_gap * 0.78) - upper_weight * (delta_gap * 0.22)) * falloff

    # Modulação sutil dos cantos da boca
    dx_scale = wide_val * (mw * 0.045)
    dx = np.sign(gx - lcx) * np.abs(nx) * dx_scale * falloff

    map_x = (gx - dx).astype(np.float32)
    map_y = (gy - dy).astype(np.float32)

    warped_roi = cv2.remap(roi, map_x, map_y, interpolation=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT_101)

    # Sombra interna sutil da cavidade oral quando a boca abre além do estado natural
    if delta_gap > 1.8 and jaw_val > 0.22:
        inner_rx = max(3.0, mw * 0.30)
        inner_ry = max(1.5, target_gap * 0.42)
        ix = (gx - lcx) / inner_rx
        iy = (gy - (lcy + delta_gap * 0.18)) / inner_ry
        mouth_interior = np.clip(1.0 - (ix * ix + iy * iy), 0.0, 1.0)
        shade_alpha = (mouth_interior ** 1.7) * min(0.58, jaw_val * 0.62)
        dark_cavity = np.array([18.0, 16.0, 28.0], dtype=np.float32)  # BGR escuro quente natural
        warped_f = warped_roi.astype(np.float32)
        warped_roi = np.clip(
            warped_f * (1.0 - shade_alpha[:, :, None]) + dark_cavity * shade_alpha[:, :, None],
            0,
            255,
        ).astype(np.uint8)

    out = frame_bgr.copy()
    out[y1:y2, x1:x2] = warped_roi
    return out


def _build_pingpong_index_map(num_base: int, target_frames: int) -> List[int]:
    """
    Gera índices de quadros com loop suave vai-e-vem (ping-pong / palíndromo)
    para evitar cortes secos quando o áudio é maior que o vídeo base.
    """
    if num_base <= 1:
        return [0] * max(1, target_frames)
    if target_frames <= num_base:
        return list(range(target_frames))

    cycle = list(range(num_base)) + list(range(num_base - 2, 0, -1))
    if not cycle:
        cycle = [0]
    repeats = (target_frames // len(cycle)) + 2
    full = (cycle * repeats)[:target_frames]
    return full


def _sync_via_synclabs_api(
    prepared_video_mp4: Path,
    audio_wav: Path,
    api_key: str,
    output_mp4: Path,
    on_step_progress: Callable[[float, str], None],
) -> None:
    """Envia vídeo + áudio para Sync Labs (/v2/generate) e baixa o MP4 sincronizado."""
    headers = {"x-api-key": api_key}
    on_step_progress(10, "Enviando vídeo e narração para Sync Labs...")

    with open(prepared_video_mp4, "rb") as vf, open(audio_wav, "rb") as af:
        files = {
            "video": (prepared_video_mp4.name, vf, "video/mp4"),
            "audio": (audio_wav.name, af, "audio/wav"),
        }
        data = {"model": "lipsync-2"}
        resp = httpx.post(
            "https://api.sync.so/v2/generate",
            headers=headers,
            data=data,
            files=files,
            timeout=300.0,
        )

    if resp.status_code >= 400:
        raise RuntimeError(
            f"Erro na API Sync Labs (HTTP {resp.status_code}): verifique sua chave ou saldo. Detalhe: {resp.text[:250]}"
        )

    payload = resp.json()
    job_id = payload.get("id")
    if not job_id:
        raise RuntimeError(f"Resposta inesperada da Sync Labs: {payload}")

    for poll_idx in range(180):
        time.sleep(4.0)
        st_resp = httpx.get(f"https://api.sync.so/v2/generate/{job_id}", headers=headers, timeout=30.0)
        if st_resp.status_code >= 400:
            continue
        st_data = st_resp.json()
        status = (st_data.get("status") or "").upper()
        pct = min(90.0, 18.0 + poll_idx * 1.5)
        on_step_progress(pct, f"Sync Labs processando lip-sync ({status or 'EM FILA'})...")

        if status == "COMPLETED":
            out_url = st_data.get("outputUrl") or st_data.get("output_url")
            if not out_url:
                raise RuntimeError("Sync Labs concluiu sem retornar URL de vídeo.")
            on_step_progress(94, "Baixando vídeo sincronizado em alta definição...")
            dl = httpx.get(out_url, follow_redirects=True, timeout=300.0)
            dl.raise_for_status()
            raw_dl = output_mp4.parent / f".synclabs_{output_mp4.stem}.mp4"
            raw_dl.write_bytes(dl.content)
            try:
                res = run_ffmpeg(
                    [
                        "-y",
                        "-i",
                        str(raw_dl),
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
                        "192k",
                        str(output_mp4),
                    ],
                    timeout=600,
                )
                if res.returncode != 0:
                    raw_dl.replace(output_mp4)
            finally:
                raw_dl.unlink(missing_ok=True)
            return

        if status in ("FAILED", "REJECTED", "CANCELED"):
            err = st_data.get("error") or st_data.get("message") or "Falha no servidor Sync Labs."
            raise RuntimeError(f"Sync Labs falhou ao sincronizar: {err}")

    raise RuntimeError("Tempo limite excedido aguardando resposta da Sync Labs.")


def _sync_via_heygen_api(
    prepared_video_mp4: Path,
    audio_wav: Path,
    api_key: str,
    output_mp4: Path,
    on_step_progress: Callable[[float, str], None],
) -> None:
    """Envia mídia para a API da HeyGen e baixa o MP4 final sincronizado."""
    on_step_progress(10, "Enviando áudio e vídeo para a HeyGen...")
    mp3_tmp = prepared_video_mp4.parent / "heygen_audio.mp3"
    run_ffmpeg(["-y", "-i", str(audio_wav), "-c:a", "libmp3lame", "-b:a", "192k", str(mp3_tmp)], timeout=120)

    # 1. Upload do áudio como asset na HeyGen
    up_audio = httpx.post(
        "https://upload.heygen.com/v1/asset",
        headers={"X-Api-Key": api_key, "Content-Type": "audio/mpeg"},
        content=mp3_tmp.read_bytes(),
        timeout=180.0,
    )
    if up_audio.status_code >= 400:
        raise RuntimeError(
            f"Erro no upload de áudio para HeyGen (HTTP {up_audio.status_code}): verifique sua chave HEYGEN_API_KEY."
        )
    audio_asset_id = (up_audio.json().get("data") or {}).get("id")

    # 2. Upload do vídeo base
    up_vid = httpx.post(
        "https://upload.heygen.com/v1/asset",
        headers={"X-Api-Key": api_key, "Content-Type": "video/mp4"},
        content=prepared_video_mp4.read_bytes(),
        timeout=300.0,
    )
    if up_vid.status_code >= 400:
        raise RuntimeError(f"Erro no upload de vídeo para HeyGen (HTTP {up_vid.status_code}): {up_vid.text[:200]}")
    video_url = (up_vid.json().get("data") or {}).get("url")

    headers_json = {"X-Api-Key": api_key, "Content-Type": "application/json"}
    gen_resp = httpx.post(
        "https://api.heygen.com/v2/video_translate",
        headers=headers_json,
        json={
            "video_url": video_url,
            "output_language": "Portuguese",
            "audio_asset_id": audio_asset_id,
        },
        timeout=90.0,
    )
    if gen_resp.status_code >= 400:
        raise RuntimeError(
            f"A API HeyGen recusou a tarefa de lip-sync (HTTP {gen_resp.status_code}): {gen_resp.text[:240]}"
        )

    trans_id = (gen_resp.json().get("data") or {}).get("video_translate_id")
    if not trans_id:
        raise RuntimeError(f"Resposta inesperada da HeyGen: {gen_resp.text[:220]}")

    for poll_idx in range(180):
        time.sleep(5.0)
        st = httpx.get(
            f"https://api.heygen.com/v2/video_translate/{trans_id}",
            headers={"X-Api-Key": api_key},
            timeout=30.0,
        )
        if st.status_code >= 400:
            continue
        data = st.json().get("data") or {}
        status = (data.get("status") or "").lower()
        on_step_progress(min(92.0, 20.0 + poll_idx * 1.4), f"HeyGen renderizando vídeo ({status})...")
        if status in ("success", "completed"):
            dl_url = data.get("url") or data.get("video_url")
            if not dl_url:
                raise RuntimeError("HeyGen concluiu sem URL de download.")
            dl = httpx.get(dl_url, follow_redirects=True, timeout=300.0)
            dl.raise_for_status()
            output_mp4.write_bytes(dl.content)
            return
        if status == "failed":
            raise RuntimeError(f"HeyGen falhou: {data.get('message') or 'Erro interno na API'}")

    raise RuntimeError("Tempo limite excedido aguardando HeyGen.")


def generate_cloned_video(
    avatar_row: Dict[str, Any],
    audio_wav: Path,
    blur_enabled: bool = True,
    blur_intensity: str = "medio",
    output_stem: Optional[str] = None,
    on_progress: Optional[ProgressCallback] = None,
    start_pct: int = 34,
) -> Dict[str, Any]:
    """
    Executa as etapas 2/3 (Fundo Desfocado + Vinheta + Loop Ping-Pong) e 3/3 (Sincronização Labial)
    exportando MP4 em 1080p na pasta /output.
    """
    settings = load_settings()
    mode = settings.get("EXECUTION_MODE", "local")
    base_video = Path(avatar_row["video_file"])
    if not base_video.exists():
        raise RuntimeError("O arquivo do vídeo base selecionado não foi encontrado.")
    if not audio_wav.exists():
        raise RuntimeError("O arquivo de áudio da narração não foi encontrado.")

    vid_info = probe_video(base_video)
    audio_dur = probe_audio_duration(audio_wav)
    if audio_dur <= 0.05:
        raise RuntimeError("O áudio de entrada está vazio ou inválido.")

    fps = 30.0
    out_w, out_h = target_1080p_dimensions(vid_info["width"], vid_info["height"])
    total_target_frames = max(15, int(math.ceil(audio_dur * fps)))

    seg_ok, face_ok = _ensure_mediapipe_models()

    # Limita quadros únicos processados do vídeo base a no máximo 450 (15s) para performance ágil e loop suave
    max_unique_frames = min(450, total_target_frames + 30)

    step2_start = start_pct
    step2_end = 67
    step3_start = 68
    step3_end = 98

    def report_s2(local_pct: float, detail: str = "") -> None:
        if on_progress:
            p = int(round(step2_start + (local_pct / 100.0) * (step2_end - step2_start)))
            on_progress(p, "2/3 Aplicando fundo desfocado...", detail)

    def report_s3(local_pct: float, detail: str = "") -> None:
        if on_progress:
            p = int(round(step3_start + (local_pct / 100.0) * (step3_end - step3_start)))
            on_progress(p, "3/3 Sincronizando vídeo...", detail)

    report_s2(4, "Segmentando pessoa e preparando cenário em 1080p...")

    segmenter = None
    if blur_enabled and seg_ok:
        seg_opts = mp_vision.ImageSegmenterOptions(
            base_options=mp_python.BaseOptions(model_asset_path=str(SELFIE_MODEL_PATH)),
            running_mode=mp_vision.RunningMode.IMAGE,
            output_confidence_masks=True,
        )
        segmenter = mp_vision.ImageSegmenter.create_from_options(seg_opts)

    landmarker = None
    if mode == "local" and face_ok:
        fl_opts = mp_vision.FaceLandmarkerOptions(
            base_options=mp_python.BaseOptions(model_asset_path=str(FACE_LANDMARKER_PATH)),
            running_mode=mp_vision.RunningMode.IMAGE,
            num_faces=1,
        )
        landmarker = mp_vision.FaceLandmarker.create_from_options(fl_opts)

    work_dir = TEMP_DIR / f"vid_{uuid.uuid4().hex[:10]}"
    work_dir.mkdir(parents=True, exist_ok=True)

    processed_frames_jpg: List[Path] = []
    frame_geoms: List[Optional[Dict[str, float]]] = []

    ksize, sigma = _blur_params_for_intensity(blur_intensity)
    vignette = _build_vignette_mask(out_w, out_h, strength=0.25)
    prev_mask: Optional[np.ndarray] = None
    prev_geom: Optional[Dict[str, float]] = None

    try:
        cap = cv2.VideoCapture(str(base_video))
        if not cap.isOpened():
            raise RuntimeError("Não foi possível abrir o vídeo base para leitura.")

        src_fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
        src_total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        est_unique = min(max_unique_frames, max(1, int(round((src_total / max(1.0, src_fps)) * fps)))) if src_total > 0 else 180

        # Lê quadros reamostrados a 30fps
        frame_idx = 0
        raw_idx = 0
        next_target_t = 0.0

        while len(processed_frames_jpg) < max_unique_frames:
            ok, frame = cap.read()
            if not ok:
                break
            cur_t = raw_idx / max(1.0, src_fps)
            raw_idx += 1
            if cur_t + 1e-4 < next_target_t:
                continue
            next_target_t += 1.0 / fps

            if frame.shape[1] != out_w or frame.shape[0] != out_h:
                frame = cv2.resize(frame, (out_w, out_h), interpolation=cv2.INTER_AREA if frame.shape[1] > out_w else cv2.INTER_LINEAR)

            # Segmentação em resolução ágil (512px no maior lado) + suavização temporal
            rgb_small_w = 512 if out_w >= out_h else int(round(512 * (out_w / out_h)))
            rgb_small_h = int(round(512 * (out_h / out_w))) if out_w >= out_h else 512
            rgb_small = cv2.cvtColor(cv2.resize(frame, (rgb_small_w, rgb_small_h)), cv2.COLOR_BGR2RGB)
            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_small)

            if landmarker is not None:
                fres = landmarker.detect(mp_img)
                if fres.face_landmarks:
                    g = _extract_mouth_geometry(fres.face_landmarks[0], out_w, out_h)
                    if g and prev_geom:
                        # Suavização temporal das coordenadas faciais
                        g = {k: 0.65 * g[k] + 0.35 * prev_geom[k] for k in g}
                    prev_geom = g or prev_geom
                frame_geoms.append(prev_geom)
            else:
                frame_geoms.append(None)

            if blur_enabled:
                if segmenter is not None:
                    sres = segmenter.segment(mp_img)
                    mask_small = sres.confidence_masks[0].numpy_view()[:, :, 0].astype(np.float32)
                else:
                    # Fallback elíptico central caso modelo não carregue
                    ys = np.linspace(-1.0, 1.0, rgb_small_h, dtype=np.float32)
                    xs = np.linspace(-1.0, 1.0, rgb_small_w, dtype=np.float32)
                    xv, yv = np.meshgrid(xs, ys)
                    mask_small = np.clip(1.25 - (xv * xv / 0.32 + (yv - 0.1) ** 2 / 0.65), 0.0, 1.0)

                if prev_mask is not None and prev_mask.shape == mask_small.shape:
                    mask_small = 0.72 * mask_small + 0.28 * prev_mask
                prev_mask = mask_small

                mask_blur = cv2.GaussianBlur(mask_small, (9, 9), 2.2)
                alpha = cv2.resize(mask_blur, (out_w, out_h), interpolation=cv2.INTER_LINEAR)[:, :, None]
                alpha = np.clip((alpha - 0.12) / 0.78, 0.0, 1.0)

                # Desfoque gaussiano rápido em meia resolução + upscale sedoso + vinheta discreta
                half_bgr = cv2.resize(frame, (out_w // 2, out_h // 2), interpolation=cv2.INTER_AREA)
                hk = max(3, (ksize // 2) | 1)
                blurred_half = cv2.GaussianBlur(half_bgr, (hk, hk), sigma * 0.5)
                blurred_bg = cv2.resize(blurred_half, (out_w, out_h), interpolation=cv2.INTER_LINEAR).astype(np.float32)
                blurred_bg *= vignette

                comp = frame.astype(np.float32) * alpha + blurred_bg * (1.0 - alpha)
                out_frame = np.clip(comp, 0, 255).astype(np.uint8)
            else:
                out_frame = frame

            jpg_path = work_dir / f"base_{frame_idx:05d}.jpg"
            cv2.imwrite(str(jpg_path), out_frame, [int(cv2.IMWRITE_JPEG_QUALITY), 95])
            processed_frames_jpg.append(jpg_path)
            frame_idx += 1

            if frame_idx % 12 == 0:
                pct = min(96.0, (frame_idx / max(1, est_unique)) * 95.0)
                Intens = {"leve": "Leve", "medio": "Médio", "forte": "Forte"}.get(blur_intensity, "Médio")
                detail_lbl = f"Desfoque {Intens} + vinheta ({frame_idx} quadros base)" if blur_enabled else f"Preparando quadros 1080p ({frame_idx})"
                report_s2(pct, detail_lbl)

        cap.release()
        if segmenter is not None:
            segmenter.close()
        if landmarker is not None:
            landmarker.close()

        if not processed_frames_jpg:
            raise RuntimeError("Nenhum quadro válido pôde ser lido do vídeo base.")

        report_s2(100, "Cenário preparado e loop vai-e-vem calculado!")

        # Constrói mapa de loop suave ping-pong para cobrir toda a duração da narração
        idx_map = _build_pingpong_index_map(len(processed_frames_jpg), total_target_frames)

        stem = output_stem or f"video_clone_{int(time.time())}_{uuid.uuid4().hex[:6]}"
        final_mp4 = OUTPUT_DIR / f"{stem}.mp4"
        final_thumb = OUTPUT_DIR / f"{stem}_thumb.jpg"
        OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

        if mode == "api":
            provider = settings.get("API_LIPSYNC_PROVIDER", "synclabs")
            api_key = (
                settings.get("SYNCLABS_API_KEY", "").strip()
                if provider == "synclabs"
                else settings.get("HEYGEN_API_KEY", "").strip()
            )
            prov_label = "Sync Labs" if provider == "synclabs" else "HeyGen"
            if not api_key:
                raise RuntimeError(
                    f"Chave da {prov_label} não configurada. Cole sua chave na aba 'Histórico e Configurações' "
                    "ou alterne para o 'Modo Local Leve (CPU)'."
                )

            report_s3(4, f"Montando vídeo base em loop suave para {prov_label}...")
            prepared_mp4 = work_dir / "prepared_loop_1080p.mp4"
            ff_cmd = [
                get_ffmpeg_exe(),
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "bgr24",
                "-s",
                f"{out_w}x{out_h}",
                "-r",
                f"{fps:.2f}",
                "-i",
                "-",
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "18",
                "-pix_fmt",
                "yuv420p",
                str(prepared_mp4),
            ]
            proc = subprocess.Popen(ff_cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
            assert proc.stdin is not None
            frame_mem_cache: Dict[int, np.ndarray] = {}
            for out_i, b_idx in enumerate(idx_map):
                if b_idx not in frame_mem_cache:
                    img = cv2.imread(str(processed_frames_jpg[b_idx]))
                    if len(frame_mem_cache) < 180:
                        frame_mem_cache[b_idx] = img
                else:
                    img = frame_mem_cache[b_idx]
                proc.stdin.write(img.tobytes())
            proc.stdin.close()
            proc.wait(timeout=600)

            if provider == "synclabs":
                _sync_via_synclabs_api(prepared_mp4, audio_wav, api_key, final_mp4, report_s3)
                engine_used = "API • Sync Labs LipSync-2 (1080p)"
            else:
                _sync_via_heygen_api(prepared_mp4, audio_wav, api_key, final_mp4, report_s3)
                engine_used = "API • HeyGen Lip-Sync (1080p)"

        else:
            report_s3(5, "Analisando fonemas e envoltória vocal para sincronização labial...")
            jaw_curve, wide_curve = _compute_audio_articulatory_curves(audio_wav, fps=fps, total_frames=total_target_frames)

            ff_cmd = [
                get_ffmpeg_exe(),
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-f",
                "rawvideo",
                "-pix_fmt",
                "bgr24",
                "-s",
                f"{out_w}x{out_h}",
                "-r",
                f"{fps:.2f}",
                "-i",
                "-",
                "-i",
                str(audio_wav),
                "-map",
                "0:v:0",
                "-map",
                "1:a:0",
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
                "192k",
                "-shortest",
                str(final_mp4),
            ]

            proc = subprocess.Popen(ff_cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE)
            assert proc.stdin is not None

            frame_mem_cache = {}
            try:
                for out_i, b_idx in enumerate(idx_map):
                    if b_idx not in frame_mem_cache:
                        loaded = cv2.imread(str(processed_frames_jpg[b_idx]))
                        if len(frame_mem_cache) < 180:
                            frame_mem_cache[b_idx] = loaded
                        base_bgr = loaded
                    else:
                        base_bgr = frame_mem_cache[b_idx]

                    geom = frame_geoms[b_idx] if b_idx < len(frame_geoms) else None
                    synced_bgr = _apply_local_mouth_articulation(
                        base_bgr,
                        geom=geom,
                        jaw_val=float(jaw_curve[out_i]),
                        wide_val=float(wide_curve[out_i]),
                    )
                    proc.stdin.write(synced_bgr.tobytes())

                    if out_i % 20 == 0:
                        pct = 10.0 + (out_i / max(1, total_target_frames)) * 86.0
                        report_s3(pct, f"Sincronizando lábios e codificando 1080p ({out_i + 1}/{total_target_frames} quadros)")
            finally:
                try:
                    proc.stdin.close()
                except Exception:
                    pass

            stderr_bytes = proc.stderr.read() if proc.stderr else b""
            ret = proc.wait(timeout=900)
            if ret != 0 or not final_mp4.exists():
                raise RuntimeError(f"Erro ao finalizar MP4 1080p: {stderr_bytes.decode('utf-8', errors='ignore')[-300:]}")

            engine_used = "Local Leve CPU • FaceMesh Lip-Sync 1080p"

        # Gera miniatura do vídeo final em /output
        run_ffmpeg(
            [
                "-y",
                "-ss",
                f"{min(1.0, audio_dur * 0.2):.2f}",
                "-i",
                str(final_mp4),
                "-frames:v",
                "1",
                "-vf",
                "scale=480:-2",
                "-q:v",
                "3",
                str(final_thumb),
            ],
            timeout=30,
        )

        report_s3(100, "Vídeo 1080p sincronizado com sucesso!")
        return {
            "mp4_file": final_mp4.name,
            "thumb_file": final_thumb.name if final_thumb.exists() else "",
            "mp4_path": final_mp4,
            "duration_sec": round(audio_dur, 2),
            "width": out_w,
            "height": out_h,
            "engine_used": engine_used,
        }
    finally:
        for f in work_dir.glob("*"):
            f.unlink(missing_ok=True)
        try:
            work_dir.rmdir()
        except Exception:
            pass
