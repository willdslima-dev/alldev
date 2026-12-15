"""Enquadramento Vertical Inteligente 9:16 com Detecção Facial YuNet (OpenCV 5 FaceDetectorYN).

Engenharia reversa do SupoClip `media/reframing.py` + `media/face_detection.py`:
- Usa o detector neural YuNet ONNX (`cv2.FaceDetectorYN`) — muito mais preciso que Haar Cascade
- Amostra quadros ao longo do corte e pondera por (área × confiança)
- Rejeita outliers espaciais para manter câmera firme no apresentador principal
- Aplica viés de terço superior (-10% altura) para posicionar os olhos na área ideal do 9:16
"""

from __future__ import annotations

from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np

from .config import BACKEND_DIR
from .ffmpeg_utils import probe_video, round_to_even

YUNET_MODEL_PATH = BACKEND_DIR / "models" / "face_detection_yunet_2023mar.onnx"


def detect_faces_in_span(
    video_path: Path,
    start_sec: float,
    end_sec: float,
) -> List[Tuple[float, float, float]]:
    """Retorna lista de (center_x, center_y, weight) dos rostos detectados via YuNet."""
    if not YUNET_MODEL_PATH.is_file():
        return []

    duration = max(0.2, end_sec - start_sec)
    interval = max(0.35, min(0.75, duration / 14.0))
    sample_times: List[float] = []
    t = start_sec
    while t < end_sec:
        sample_times.append(t)
        t += interval
    if not sample_times:
        sample_times = [start_sec]

    try:
        detector = cv2.FaceDetectorYN.create(
            str(YUNET_MODEL_PATH),
            "",
            (320, 320),
            0.58,
            0.3,
            25,
        )
    except Exception:
        return []

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return []

    detections: List[Tuple[float, float, float]] = []
    last_input_size: Optional[Tuple[int, int]] = None
    try:
        for sample_t in sample_times:
            cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, sample_t) * 1000.0)
            ok, frame = cap.read()
            if not ok or frame is None:
                continue

            h, w = frame.shape[:2]
            if w <= 0 or h <= 0:
                continue

            scale = min(1.0, 720.0 / float(w))
            small = (
                cv2.resize(frame, (max(1, int(round(w * scale))), max(1, int(round(h * scale)))), interpolation=cv2.INTER_AREA)
                if scale < 1.0
                else frame
            )
            cur_size = (small.shape[1], small.shape[0])
            if cur_size != last_input_size:
                detector.setInputSize(cur_size)
                last_input_size = cur_size

            _, faces = detector.detect(np.ascontiguousarray(small))
            if faces is None or len(faces) == 0:
                continue

            # Escolhe o rosto com maior (área * score) no quadro
            best_face = max(
                faces,
                key=lambda f: max(1.0, float(f[2]) * float(f[3])) * float(f[-1]),
            )
            fx, fy, fw, fh = (float(v) / scale for v in best_face[:4])
            score = float(best_face[-1])
            cx = fx + fw / 2.0
            cy = fy + fh / 2.0
            area_frac = (fw * fh) / float(w * h)
            if area_frac >= 0.0025 and score >= 0.58:
                detections.append((cx, cy, area_frac * score))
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
        try:
            dets = detect_faces_in_span(video_path, start_sec, end_sec)
        except Exception:
            dets = []
        faces_found = len(dets)
        if dets:
            xs = np.array([d[0] for d in dets])
            ys = np.array([d[1] for d in dets])
            ws = np.array([d[2] for d in dets])

            med_x = float(np.median(xs))
            keep = np.abs(xs - med_x) <= max(src_w * 0.28, 120.0)
            if np.any(keep):
                xs, ys, ws = xs[keep], ys[keep], ws[keep]

            total_w = float(np.sum(ws))
            cx = float(np.sum(xs * ws) / total_w) if total_w > 0 else med_x
            cy = float(np.sum(ys * ws) / total_w) if total_w > 0 else float(np.median(ys))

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
