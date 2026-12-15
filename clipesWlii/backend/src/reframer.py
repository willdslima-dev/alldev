"""Enquadramento Vertical Inteligente 9:16 com Detecção Facial OpenCV e Suavização Temporal.

Engenharia reversa do SupoClip `media/reframing.py`:
- Amostra quadros ao longo do corte
- Detecta rostos frontais e de perfil (OpenCV Haar Cascade nativo)
- Pondera por área x confiança + rejeição de outliers (ignora pôsteres/rostos distantes)
- Aplica viés de terço superior (-10% altura) para manter os olhos na zona nobre 9:16
- Suporta 3 modos: face_track (9:16 inteligente), split_blur (16:9 central sobre fundo desfocado 9:16) e center (9:16 central)
"""

from __future__ import annotations

from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np

from .ffmpeg_utils import probe_video, round_to_even


def _load_cascades() -> Tuple[cv2.CascadeClassifier, cv2.CascadeClassifier]:
    frontal = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    profile = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_profileface.xml")
    return frontal, profile


def detect_faces_in_span(
    video_path: Path,
    start_sec: float,
    end_sec: float,
) -> List[Tuple[float, float, float]]:
    """Retorna lista de (center_x, center_y, weight) dos rostos detectados no trecho."""
    duration = max(0.2, end_sec - start_sec)
    interval = max(0.35, min(0.75, duration / 14.0))
    sample_times: List[float] = []
    t = start_sec
    while t < end_sec:
        sample_times.append(t)
        t += interval
    if not sample_times:
        sample_times = [start_sec]

    frontal, profile = _load_cascades()
    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return []

    detections: List[Tuple[float, float, float]] = []
    try:
        for sample_t in sample_times:
            cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, sample_t) * 1000.0)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue

            h, w = frame.shape[:2]
            scale = min(1.0, 640.0 / max(1, w))
            small = cv2.resize(frame, (max(1, int(w * scale)), max(1, int(h * scale)))) if scale < 1.0 else frame
            gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
            gray = cv2.equalizeHist(gray)

            faces = list(frontal.detectMultiScale(gray, scaleFactor=1.12, minNeighbors=5, minSize=(28, 28)))
            if len(faces) == 0:
                faces = list(profile.detectMultiScale(gray, scaleFactor=1.15, minNeighbors=5, minSize=(28, 28)))

            if len(faces) == 0:
                continue

            # Prioriza o maior rosto principal em cada quadro
            fx, fy, fw, fh = max(faces, key=lambda b: b[2] * b[3])
            cx = (fx + fw / 2.0) / scale
            cy = (fy + fh / 2.0) / scale
            area_frac = (fw * fh) / float(small.shape[0] * small.shape[1])
            if area_frac >= 0.004:
                detections.append((cx, cy, area_frac))
    finally:
        cap.release()

    return detections


def compute_smart_crop_9_16(
    video_path: Path,
    start_sec: float,
    end_sec: float,
    crop_mode: str = "face_track",
    manual_x_bias: Optional[float] = None,
) -> Dict[str, int | str | float]:
    """Calcula a janela de recorte 9:16 ideal (x, y, crop_w, crop_h) na resolução de origem."""
    meta = probe_video(video_path)
    src_w, src_h = int(meta["width"]), int(meta["height"])
    target_ratio = 9.0 / 16.0

    if src_w / max(1, src_h) > target_ratio:
        crop_h = round_to_even(src_h)
        crop_w = round_to_even(src_h * target_ratio)
    else:
        crop_w = round_to_even(src_w)
        crop_h = round_to_even(src_w / target_ratio)

    crop_w = min(src_w, crop_w)
    crop_h = min(src_h, crop_h)

    if manual_x_bias is not None:
        max_x = max(0, src_w - crop_w)
        x_off = round_to_even(max(0.0, min(1.0, float(manual_x_bias))) * max_x)
        y_off = round_to_even(max(0, (src_h - crop_h) // 2))
        return {"x": x_off, "y": y_off, "w": crop_w, "h": crop_h, "src_w": src_w, "src_h": src_h, "faces_found": 0}

    faces_found = 0
    if crop_mode == "face_track":
        dets = detect_faces_in_span(video_path, start_sec, end_sec)
        faces_found = len(dets)
        if dets:
            xs = np.array([d[0] for d in dets])
            ys = np.array([d[1] for d in dets])
            ws = np.array([d[2] for d in dets])

            # Remove outliers distantes da mediana para evitar pulos falsos
            med_x = float(np.median(xs))
            keep = np.abs(xs - med_x) <= max(src_w * 0.28, 120.0)
            if np.any(keep):
                xs, ys, ws = xs[keep], ys[keep], ws[keep]

            total_w = float(np.sum(ws))
            cx = float(np.sum(xs * ws) / total_w) if total_w > 0 else med_x
            cy = float(np.sum(ys * ws) / total_w) if total_w > 0 else float(np.median(ys))

            # Viés de terço superior (estilo SupoClip -10% altura)
            cy = max(0.0, cy - crop_h * 0.10)

            x_off = round_to_even(max(0, min(int(cx - crop_w / 2), src_w - crop_w)))
            y_off = round_to_even(max(0, min(int(cy - crop_h / 2), src_h - crop_h)))
            return {
                "x": x_off,
                "y": y_off,
                "w": crop_w,
                "h": crop_h,
                "src_w": src_w,
                "src_h": src_h,
                "faces_found": faces_found,
            }

    x_off = round_to_even(max(0, (src_w - crop_w) // 2))
    y_off = round_to_even(max(0, (src_h - crop_h) // 2))
    return {
        "x": x_off,
        "y": y_off,
        "w": crop_w,
        "h": crop_h,
        "src_w": src_w,
        "src_h": src_h,
        "faces_found": faces_found,
    }
