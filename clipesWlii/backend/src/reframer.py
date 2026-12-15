"""Enquadramento Inteligente Estilo OpusClip (Auto-Layout, Split-Screen Cima/Baixo React & Podcast, Face-Track 9:16).

Modos suportados:
- `auto_opus`: Analisa os rostos no trecho com YuNet e escolhe automaticamente entre:
    1) `split_podcast` (2 pessoas conversando -> Pessoa A em cima + Pessoa B embaixo)
    2) `split_react` (1 facecam de canto/lateral em vídeo de react/live -> Conteúdo amplo em cima + Close no rosto embaixo)
    3) `face_track` (1 apresentador principal -> Tela cheia 9:16 focada no rosto)
    4) `split_blur` (0 rostos / paisagem / slides -> Quadro 16:9 nítido sobre fundo 9:16 desfocado)
- `split_top_bottom`: Força tela dividida em Cima & Baixo (2 rostos ou Conteúdo + Rosto, com suporte a inversão e caixas manuais)
- `face_track`: Tela cheia 9:16 rastreando o rosto principal
- `split_blur`: Cinema Blur (16:9 inteiro no centro)
- `center`: Corte 9:16 centralizado clássico
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np

from .config import BACKEND_DIR
from .ffmpeg_utils import probe_video, round_to_even

YUNET_MODEL_PATH = BACKEND_DIR / "models" / "face_detection_yunet_2023mar.onnx"


def _clamp_box(
    cx: float,
    cy: float,
    box_w: int,
    box_h: int,
    src_w: int,
    src_h: int,
) -> Dict[str, int]:
    bw = min(src_w, max(64, round_to_even(box_w)))
    bh = min(src_h, max(64, round_to_even(box_h)))
    x = round_to_even(max(0, min(int(round(cx - bw / 2.0)), src_w - bw)))
    y = round_to_even(max(0, min(int(round(cy - bh / 2.0)), src_h - bh)))
    return {"x": x, "y": y, "w": bw, "h": bh}


def _box_from_normalized(
    norm_box: Dict[str, float],
    target_aspect: float,
    src_w: int,
    src_h: int,
) -> Dict[str, int]:
    """Converte controles manuais {cx, cy, zoom} (0..1, zoom >= 1.0) em caixa de pixels respeitando target_aspect."""
    zoom = max(1.0, min(4.0, float(norm_box.get("zoom", 1.3))))
    cx_frac = max(0.0, min(1.0, float(norm_box.get("cx", 0.5))))
    cy_frac = max(0.0, min(1.0, float(norm_box.get("cy", 0.5))))

    # Maior caixa possível com target_aspect na fonte, dividida pelo zoom
    if src_w / max(1, src_h) > target_aspect:
        max_h = float(src_h)
        max_w = max_h * target_aspect
    else:
        max_w = float(src_w)
        max_h = max_w / target_aspect

    bw = round_to_even(max_w / zoom)
    bh = round_to_even(max_h / zoom)
    return _clamp_box(cx_frac * src_w, cy_frac * src_h, bw, bh, src_w, src_h)


def _box_to_normalized(box: Dict[str, int], target_aspect: float, src_w: int, src_h: int) -> Dict[str, float]:
    if src_w / max(1, src_h) > target_aspect:
        max_w = float(src_h) * target_aspect
    else:
        max_w = float(src_w)
    zoom = round(max(1.0, min(4.0, max_w / max(1.0, float(box["w"])))), 2)
    cx = round((box["x"] + box["w"] / 2.0) / max(1, src_w), 3)
    cy = round((box["y"] + box["h"] / 2.0) / max(1, src_h), 3)
    return {"cx": cx, "cy": cy, "zoom": zoom}


def scan_faces_in_span(
    video_path: Path,
    start_sec: float,
    end_sec: float,
) -> List[List[Tuple[float, float, float, float, float]]]:
    """Amostra quadros e retorna por quadro uma lista de rostos (cx, cy, w, h, score) em pixels."""
    if not YUNET_MODEL_PATH.is_file():
        return []

    duration = max(0.2, end_sec - start_sec)
    interval = max(0.4, min(0.85, duration / 14.0))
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
            0.55,
            0.3,
            15,
        )
    except Exception:
        return []

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return []

    per_frame: List[List[Tuple[float, float, float, float, float]]] = []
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

            scale = min(1.0, 768.0 / float(w))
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
            frame_faces: List[Tuple[float, float, float, float, float]] = []
            if faces is not None and len(faces) > 0:
                for f in faces:
                    fx, fy, fw, fh = (float(v) / scale for v in f[:4])
                    score = float(f[-1])
                    area_frac = (fw * fh) / float(w * h)
                    if area_frac >= 0.0012 and score >= 0.55:
                        frame_faces.append((fx + fw / 2.0, fy + fh / 2.0, fw, fh, score))
            per_frame.append(frame_faces)
    finally:
        cap.release()

    return per_frame


def _cluster_face_tracks(
    per_frame: List[List[Tuple[float, float, float, float, float]]],
    src_w: int,
    src_h: int,
) -> List[Dict[str, float]]:
    """Agrupa detecções faciais espacialmente em trilhas estáveis (ex: facecam fixa + apresentador ou 2 convidados)."""
    clusters: List[List[Tuple[float, float, float, float, float]]] = []
    dist_thresh = max(src_w * 0.16, 110.0)

    for frame_faces in per_frame:
        for det in frame_faces:
            cx, cy = det[0], det[1]
            best_idx = None
            best_dist = dist_thresh
            for idx, cl in enumerate(clusters):
                mean_x = sum(x[0] for x in cl) / len(cl)
                mean_y = sum(x[1] for x in cl) / len(cl)
                d = float(np.hypot(cx - mean_x, cy - mean_y))
                if d < best_dist:
                    best_dist = d
                    best_idx = idx
            if best_idx is not None:
                clusters[best_idx].append(det)
            else:
                clusters.append([det])

    total_frames = max(1, len(per_frame))
    summaries: List[Dict[str, float]] = []
    for cl in clusters:
        presence = len(cl) / float(total_frames)
        if len(cl) < 2 and total_frames >= 4:
            continue
        weights = np.array([d[2] * d[3] * d[4] for d in cl])
        w_sum = float(np.sum(weights)) or 1.0
        cx = float(np.sum([d[0] * w for d, w in zip(cl, weights)]) / w_sum)
        cy = float(np.sum([d[1] * w for d, w in zip(cl, weights)]) / w_sum)
        fw = float(np.median([d[2] for d in cl]))
        fh = float(np.median([d[3] for d in cl]))
        area_frac = (fw * fh) / float(max(1, src_w * src_h))
        summaries.append({
            "cx": cx,
            "cy": cy,
            "fw": fw,
            "fh": fh,
            "area_frac": area_frac,
            "presence": presence,
            "weight": presence * (area_frac ** 0.5),
        })

    summaries.sort(key=lambda s: s["weight"], reverse=True)
    return summaries


def _face_zoom_box(
    face: Dict[str, float],
    slot_aspect: float,
    src_w: int,
    src_h: int,
) -> Dict[str, int]:
    """Cria uma caixa de close-up confortável ao redor de um rosto para caber em uma metade do Split-Screen."""
    # Queremos que a altura do rosto ocupe ~36% da altura da caixa (enquadramento ombros + cabeça estilo OpusClip)
    desired_h = max(src_h * 0.28, min(float(src_h), face["fh"] * 2.85))
    desired_w = desired_h * slot_aspect
    if desired_w > src_w:
        desired_w = float(src_w)
        desired_h = desired_w / slot_aspect

    # Leve viés superior para não cortar o topo da cabeça
    cy_biased = face["cy"] - desired_h * 0.04
    return _clamp_box(face["cx"], cy_biased, int(desired_w), int(desired_h), src_w, src_h)


def _content_box_avoiding_facecam(
    face: Optional[Dict[str, float]],
    slot_aspect: float,
    src_w: int,
    src_h: int,
) -> Dict[str, int]:
    """Seleciona a área principal de conteúdo do vídeo (ex: em um react), desviando da facecam do canto."""
    if src_w / max(1, src_h) > slot_aspect:
        box_h = src_h
        box_w = int(round(src_h * slot_aspect))
    else:
        box_w = src_w
        box_h = int(round(src_w / slot_aspect))

    target_cx = src_w * 0.5
    target_cy = src_h * 0.48

    if face is not None:
        # Se a facecam está na esquerda (cx < 0.35), desloca o quadro de conteúdo para a direita, e vice-versa
        fx_frac = face["cx"] / max(1, src_w)
        if fx_frac < 0.36:
            target_cx = min(src_w * 0.68, src_w - box_w / 2.0)
        elif fx_frac > 0.64:
            target_cx = max(src_w * 0.32, box_w / 2.0)

    return _clamp_box(target_cx, target_cy, box_w, box_h, src_w, src_h)


def _is_react_or_corner_facecam(face: Dict[str, float], src_w: int, src_h: int) -> bool:
    """Detecta se o rosto é típico de React / Streamer / Picture-in-Picture (canto, lateral ou área compacta)."""
    fx = face["cx"] / max(1, src_w)
    fy = face["cy"] / max(1, src_h)
    area = face["area_frac"]
    in_side_band = fx < 0.34 or fx > 0.66
    in_corner_y = fy < 0.38 or fy > 0.58
    compact_face = area < 0.048
    return (in_side_band and compact_face) or (in_corner_y and area < 0.038) or area < 0.022


def plan_clip_layout(
    video_path: Path,
    start_sec: float,
    end_sec: float,
    *,
    crop_mode: str = "auto_opus",
    out_w: int = 720,
    out_h: int = 1280,
    manual_x_bias: Optional[float] = None,
    split_ratio: float = 0.50,
    swap_split: bool = False,
    top_box_manual: Optional[Dict[str, float]] = None,
    bottom_box_manual: Optional[Dict[str, float]] = None,
    top_fit_16_9: bool = False,
) -> Dict[str, Any]:
    """Planeja o enquadramento completo do clipe (Tela Cheia 9:16, Cinema Blur ou Split-Screen Cima & Baixo)."""
    meta = probe_video(video_path)
    src_w, src_h = int(meta["width"]), int(meta["height"])
    is_landscape = src_w > src_h * 1.15

    ratio = max(0.35, min(0.65, float(split_ratio or 0.50)))
    top_out_h = round_to_even(out_h * ratio)
    bot_out_h = out_h - top_out_h
    top_aspect = out_w / float(max(2, top_out_h))
    bot_aspect = out_w / float(max(2, bot_out_h))

    faces_per_frame: List[List[Tuple[float, float, float, float, float]]] = []
    clusters: List[Dict[str, float]] = []
    if crop_mode in ("auto_opus", "split_top_bottom", "face_track"):
        try:
            faces_per_frame = scan_faces_in_span(video_path, start_sec, end_sec)
            clusters = _cluster_face_tracks(faces_per_frame, src_w, src_h)
        except Exception:
            clusters = []

    resolved_mode = crop_mode
    sub_kind = "single"

    # Decisão automática estilo OpusClip
    if crop_mode == "auto_opus":
        if not is_landscape:
            resolved_mode = "center"
        elif len(clusters) >= 2:
            f1, f2 = clusters[0], clusters[1]
            horiz_sep = abs(f1["cx"] - f2["cx"]) / float(max(1, src_w))
            if horiz_sep >= 0.20 and f2["presence"] >= 0.22:
                resolved_mode = "split_top_bottom"
                sub_kind = "two_speakers"
            elif _is_react_or_corner_facecam(f1, src_w, src_h):
                resolved_mode = "split_top_bottom"
                sub_kind = "react_facecam"
            else:
                resolved_mode = "face_track"
        elif len(clusters) == 1:
            if _is_react_or_corner_facecam(clusters[0], src_w, src_h):
                resolved_mode = "split_top_bottom"
                sub_kind = "react_facecam"
            else:
                resolved_mode = "face_track"
        else:
            resolved_mode = "split_blur"

    # Construção do modo Split-Screen Cima & Baixo
    if resolved_mode == "split_top_bottom":
        if len(clusters) >= 2 and abs(clusters[0]["cx"] - clusters[1]["cx"]) / float(max(1, src_w)) >= 0.20 and sub_kind != "react_facecam":
            # Podcast / Entrevista com 2 pessoas: ordena da esquerda p/ direita para consistência visual
            left_f, right_f = sorted(clusters[:2], key=lambda c: c["cx"])
            auto_top = _face_zoom_box(left_f, top_aspect, src_w, src_h)
            auto_bot = _face_zoom_box(right_f, bot_aspect, src_w, src_h)
            sub_kind = "two_speakers"
        elif len(clusters) >= 1:
            # React / Gameplay / Live: Conteúdo em Cima + Close no Rosto embaixo!
            main_face = clusters[0]
            auto_top = _content_box_avoiding_facecam(main_face, top_aspect, src_w, src_h)
            auto_bot = _face_zoom_box(main_face, bot_aspect, src_w, src_h)
            sub_kind = "react_facecam"
        else:
            # Sem rosto detectado, mas usuário pediu Cima & Baixo: quadro geral em cima + centro aproximado embaixo
            auto_top = _content_box_avoiding_facecam(None, top_aspect, src_w, src_h)
            auto_bot = _box_from_normalized({"cx": 0.5, "cy": 0.55, "zoom": 1.8}, bot_aspect, src_w, src_h)
            sub_kind = "manual_split"

        if swap_split:
            # Re-adapta proporções se top_out_h != bot_out_h
            auto_top, auto_bot = auto_bot, auto_top

        top_box = (
            _box_from_normalized(top_box_manual, top_aspect, src_w, src_h)
            if top_box_manual
            else auto_top
        )
        bot_box = (
            _box_from_normalized(bottom_box_manual, bot_aspect, src_w, src_h)
            if bottom_box_manual
            else auto_bot
        )

        return {
            "resolved_mode": "split_top_bottom",
            "sub_kind": sub_kind,
            "src_w": src_w,
            "src_h": src_h,
            "split_ratio": ratio,
            "top_out_h": top_out_h,
            "bot_out_h": bot_out_h,
            "top_box": top_box,
            "bot_box": bot_box,
            "top_norm": _box_to_normalized(top_box, top_aspect, src_w, src_h),
            "bot_norm": _box_to_normalized(bot_box, bot_aspect, src_w, src_h),
            "top_fit_16_9": bool(top_fit_16_9),
            "recommended_caption_y": ratio,  # Legenda bem na costura central estilo OpusClip!
            "faces_found": len(clusters),
        }

    # Modos de quadro único (face_track, split_blur, center)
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
        x_off = round_to_even(max(0.0, min(1.0, float(manual_x_bias))) * max(0, src_w - crop_w))
        y_off = round_to_even(max(0, (src_h - crop_h) // 2))
    elif resolved_mode == "face_track" and clusters:
        primary = clusters[0]
        cy = max(0.0, primary["cy"] - crop_h * 0.10)
        box = _clamp_box(primary["cx"], cy, crop_w, crop_h, src_w, src_h)
        x_off, y_off = box["x"], box["y"]
    else:
        x_off = round_to_even(max(0, (src_w - crop_w) // 2))
        y_off = round_to_even(max(0, (src_h - crop_h) // 2))

    return {
        "resolved_mode": resolved_mode,
        "sub_kind": "single",
        "src_w": src_w,
        "src_h": src_h,
        "x": x_off,
        "y": y_off,
        "w": crop_w,
        "h": crop_h,
        "recommended_caption_y": None,
        "faces_found": len(clusters),
    }


def compute_smart_crop_9_16(
    video_path: Path,
    start_sec: float,
    end_sec: float,
    crop_mode: str = "face_track",
    manual_x_bias: Optional[float] = None,
) -> Dict[str, Any]:
    """Compatibilidade direta com chamadas legadas."""
    return plan_clip_layout(
        video_path,
        start_sec,
        end_sec,
        crop_mode=crop_mode,
        manual_x_bias=manual_x_bias,
    )
