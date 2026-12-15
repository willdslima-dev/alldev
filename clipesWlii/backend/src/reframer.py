"""Diretor Inteligente de Cenas Estilo OpusClip (Multi-Shot Dinâmico + Detecção de Pausa + Split-Screen).

Como funciona o modo `auto_opus` (Diretor Dinâmico Inteligente):
1. Analisa o trecho a cada 0.25s (4 fps) detectando cortes secos de edição (`scene_diff`) e movimento de pixels.
2. Classifica cada cena do clipe individualmente:
   - **Criador em Tela Cheia comentando** (1 rosto grande sem PiP ativa): muda na hora para **9:16 Tela Cheia no Rosto** (e desce as legendas para 76% para não cobrir a boca!).
   - **Vídeo Pausado com Facecam no canto** (movimento na área de conteúdo cai p/ ~0 por >= 2s enquanto a facecam se mexe): dá **Zoom 9:16 Tela Cheia no Criador** durante o comentário e volta para **Cima & Baixo** assim que o vídeo despausa!
   - **React Rolando / 2 Pessoas** (conteúdo em movimento + facecam PiP em qualquer canto, mesmo se a PiP mudar de canto no meio do vídeo!): monta **Cima & Baixo (Conteúdo em cima + Close na Facecam embaixo)** e centraliza as legendas na divisa (50%).
   - **Cena sem rosto (mapa, texto, paisagem)**: usa **Cinema Blur 16:9** ou enquadramento central limpo.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np

from .config import BACKEND_DIR
from .ffmpeg_utils import probe_video, round_to_even

YUNET_MODEL_PATH = BACKEND_DIR / "models" / "face_detection_yunet_2023mar.onnx"

MIN_SHOT_SECONDS = 1.4
PAUSE_FREEZE_MOTION_THRESH = 1.05
PAUSE_MIN_DURATION_SECONDS = 2.0
SCENE_CUT_DIFF_THRESH = 25.0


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
    zoom = max(1.0, min(4.0, float(norm_box.get("zoom", 1.3))))
    cx_frac = max(0.0, min(1.0, float(norm_box.get("cx", 0.5))))
    cy_frac = max(0.0, min(1.0, float(norm_box.get("cy", 0.5))))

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


def _is_pip_candidate(cx_frac: float, cy_frac: float, area_frac: float) -> bool:
    """Identifica se um rosto tem tamanho e posição de câmera PiP/Facecam real (ignorando miniaturas no fundo)."""
    if not (0.0060 <= area_frac <= 0.042):
        return False
    in_corner_y = cy_frac < 0.25 or cy_frac > 0.55
    in_far_x = cx_frac < 0.22 or cx_frac > 0.85
    in_side_x = cx_frac < 0.30 or cx_frac > 0.70
    return (in_side_x and in_corner_y) or in_far_x


def _face_zoom_box(
    face: Dict[str, float],
    slot_aspect: float,
    src_w: int,
    src_h: int,
) -> Dict[str, int]:
    desired_h = max(src_h * 0.27, min(float(src_h), face["fh"] * 2.85))
    desired_w = desired_h * slot_aspect
    if desired_w > src_w:
        desired_w = float(src_w)
        desired_h = desired_w / slot_aspect
    cy_biased = face["cy"] - desired_h * 0.04
    return _clamp_box(face["cx"], cy_biased, int(desired_w), int(desired_h), src_w, src_h)


def _fullscreen_9_16_box_for_face(
    face: Optional[Dict[str, float]],
    src_w: int,
    src_h: int,
    zoom_pip: bool = False,
) -> Dict[str, int]:
    """Calcula recorte 9:16 tela cheia (normal para câmera cheia, ou aproximado se o vídeo de fundo estiver pausado)."""
    target_ratio = 9.0 / 16.0
    if src_w / max(1, src_h) > target_ratio:
        full_h = round_to_even(src_h)
        full_w = round_to_even(src_h * target_ratio)
    else:
        full_w = round_to_even(src_w)
        full_h = round_to_even(src_w / target_ratio)

    if face is None:
        return _clamp_box(src_w * 0.5, src_h * 0.5, full_w, full_h, src_w, src_h)

    if zoom_pip:
        # Quando o vídeo principal foi pausado e só a facecam PiP fala, aproxima na facecam em proporção 9:16
        desired_h = max(src_h * 0.36, min(float(full_h), face["fh"] * 3.4))
        desired_w = desired_h * target_ratio
        return _clamp_box(face["cx"], face["cy"] - desired_h * 0.04, int(desired_w), int(desired_h), src_w, src_h)

    cy = max(0.0, face["cy"] - full_h * 0.08)
    return _clamp_box(face["cx"], cy, full_w, full_h, src_w, src_h)


def _content_box_avoiding_facecam(
    pip_face: Optional[Dict[str, float]],
    content_face: Optional[Dict[str, float]],
    slot_aspect: float,
    src_w: int,
    src_h: int,
) -> Dict[str, int]:
    if src_w / max(1, src_h) > slot_aspect:
        box_h = src_h
        box_w = int(round(src_h * slot_aspect))
    else:
        box_w = src_w
        box_h = int(round(src_w / slot_aspect))

    if content_face is not None:
        # Foca no personagem/assunto do vídeo principal!
        return _clamp_box(content_face["cx"], content_face["cy"] - box_h * 0.05, box_w, box_h, src_w, src_h)

    target_cx = src_w * 0.5
    target_cy = src_h * 0.48
    if pip_face is not None:
        fx_frac = pip_face["cx"] / max(1, src_w)
        if fx_frac < 0.34:
            target_cx = min(src_w * 0.66, src_w - box_w / 2.0)
        elif fx_frac > 0.66:
            target_cx = max(src_w * 0.34, box_w / 2.0)

    return _clamp_box(target_cx, target_cy, box_w, box_h, src_w, src_h)


def _analyze_timeline_samples(
    video_path: Path,
    start_sec: float,
    end_sec: float,
    src_w: int,
    src_h: int,
    step_sec: float = 0.25,
) -> List[Dict[str, Any]]:
    """Amostra o trecho a 4 fps coletando rostos YuNet + diferença de quadro para cortes secos e pausas."""
    if not YUNET_MODEL_PATH.is_file():
        return []

    try:
        detector = cv2.FaceDetectorYN.create(
            str(YUNET_MODEL_PATH),
            "",
            (320, 320),
            0.56,
            0.3,
            12,
        )
    except Exception:
        return []

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        return []

    samples: List[Dict[str, Any]] = []
    an_w = 640
    an_h = max(180, int(round(src_h * (an_w / float(max(1, src_w))))))
    detector.setInputSize((an_w, an_h))

    prev_gray: Optional[np.ndarray] = None
    t = start_sec
    try:
        while t < end_sec - 0.02:
            cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, t) * 1000.0)
            ok, frame = cap.read()
            if not ok or frame is None:
                t += step_sec
                continue

            small = cv2.resize(frame, (an_w, an_h), interpolation=cv2.INTER_AREA)
            gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)

            _, raw_faces = detector.detect(np.ascontiguousarray(small))
            faces: List[Dict[str, float]] = []
            if raw_faces is not None and len(raw_faces) > 0:
                sx = src_w / float(an_w)
                sy = src_h / float(an_h)
                for f in raw_faces:
                    score = float(f[-1])
                    if score < 0.56:
                        continue
                    fw = float(f[2]) * sx
                    fh = float(f[3]) * sy
                    area_frac = (fw * fh) / float(max(1, src_w * src_h))
                    if area_frac < 0.0040:
                        continue
                    cx = (float(f[0]) + float(f[2]) / 2.0) * sx
                    cy = (float(f[1]) + float(f[3]) / 2.0) * sy
                    faces.append({
                        "cx": cx,
                        "cy": cy,
                        "fw": fw,
                        "fh": fh,
                        "cx_frac": cx / float(src_w),
                        "cy_frac": cy / float(src_h),
                        "area_frac": area_frac,
                        "score": score,
                    })
                faces.sort(key=lambda d: d["area_frac"] * d["score"], reverse=True)

            scene_diff = 0.0
            content_mot = 5.0
            pip_mot = 5.0
            if prev_gray is not None:
                abs_diff = np.abs(gray.astype(np.int16) - prev_gray.astype(np.int16))
                scene_diff = float(np.mean(abs_diff))

                # Se houver candidata a PiP neste quadro, mede movimento fora dela vs dentro dela
                pip_f = next((fc for fc in faces if _is_pip_candidate(fc["cx_frac"], fc["cy_frac"], fc["area_frac"])), None)
                if pip_f is not None:
                    px0 = max(0, int((pip_f["cx_frac"] - 0.16) * an_w))
                    px1 = min(an_w, int((pip_f["cx_frac"] + 0.16) * an_w))
                    py0 = max(0, int((pip_f["cy_frac"] - 0.20) * an_h))
                    py1 = min(an_h, int((pip_f["cy_frac"] + 0.20) * an_h))
                    mask = np.ones((an_h, an_w), dtype=bool)
                    mask[py0:py1, px0:px1] = False
                    content_mot = float(np.mean(abs_diff[mask])) if np.any(mask) else scene_diff
                    pip_region = abs_diff[py0:py1, px0:px1]
                    pip_mot = float(np.mean(pip_region)) if pip_region.size > 0 else 0.0
                else:
                    content_mot = scene_diff

            prev_gray = gray
            samples.append({
                "rel_t": round(max(0.0, t - start_sec), 3),
                "scene_diff": scene_diff,
                "content_mot": content_mot,
                "pip_mot": pip_mot,
                "faces": faces,
            })
            t += step_sec
    finally:
        cap.release()

    return samples


def _cluster_shot_faces(samples: List[Dict[str, Any]], src_w: int, src_h: int) -> List[Dict[str, float]]:
    clusters: List[List[Dict[str, float]]] = []
    dist_thresh = max(src_w * 0.14, 95.0)

    for smp in samples:
        for fc in smp["faces"]:
            best_i = None
            best_d = dist_thresh
            for idx, cl in enumerate(clusters):
                mx = sum(x["cx"] for x in cl) / len(cl)
                my = sum(x["cy"] for x in cl) / len(cl)
                d = float(np.hypot(fc["cx"] - mx, fc["cy"] - my))
                if d < best_d:
                    best_d = d
                    best_i = idx
            if best_i is not None:
                clusters[best_i].append(fc)
            else:
                clusters.append([fc])

    n_frames = max(1, len(samples))
    out: List[Dict[str, float]] = []
    for cl in clusters:
        presence = len(cl) / float(n_frames)
        if presence < 0.22 and len(cl) < 2:
            continue
        cx = float(np.median([x["cx"] for x in cl]))
        cy = float(np.median([x["cy"] for x in cl]))
        fw = float(np.median([x["fw"] for x in cl]))
        fh = float(np.median([x["fh"] for x in cl]))
        area_frac = float(np.median([x["area_frac"] for x in cl]))
        out.append({
            "cx": cx,
            "cy": cy,
            "fw": fw,
            "fh": fh,
            "cx_frac": cx / float(max(1, src_w)),
            "cy_frac": cy / float(max(1, src_h)),
            "area_frac": area_frac,
            "presence": presence,
            "weight": presence * (area_frac ** 0.5),
        })
    out.sort(key=lambda c: c["weight"], reverse=True)
    return out


def _build_dynamic_opus_segments(
    samples: List[Dict[str, Any]],
    clip_duration: float,
    src_w: int,
    src_h: int,
    top_aspect: float,
    bot_aspect: float,
    swap_split: bool = False,
) -> List[Dict[str, Any]]:
    """Divide o clipe em planos de corte inteligentes, alternando entre Split-Screen e Tela Cheia nas pausas/comentários."""
    if not samples:
        full_box = _fullscreen_9_16_box_for_face(None, src_w, src_h)
        return [{
            "start": 0.0,
            "end": round(clip_duration, 3),
            "mode": "split_blur",
            "reason": "no_samples",
            "box": full_box,
        }]

    # 1. Identifica cortes de cena (scene_diff alto)
    cut_indices = [0]
    for idx in range(1, len(samples)):
        if samples[idx]["scene_diff"] >= SCENE_CUT_DIFF_THRESH:
            cut_indices.append(idx)
    cut_indices.append(len(samples))

    # 2. Subdivide tomadas longas caso o criador pause/despause o vídeo sem cortar a cena no OBS!
    refined_ranges: List[Tuple[int, int]] = []
    step_est = clip_duration / float(max(1, len(samples)))
    min_pause_frames = max(4, int(round(PAUSE_MIN_DURATION_SECONDS / max(0.1, step_est))))

    for a, b in zip(cut_indices[:-1], cut_indices[1:]):
        if b - a < min_pause_frames * 2:
            refined_ranges.append((a, b))
            continue
        # Verifica se há transição clara entre "vídeo em movimento" e "vídeo congelado (pausado)"
        is_paused_flags = [
            (samples[k]["content_mot"] < PAUSE_FREEZE_MOTION_THRESH and samples[k]["pip_mot"] >= 1.1)
            for k in range(a, b)
        ]
        cur_start = a
        k = a
        while k < b:
            state = is_paused_flags[k - a]
            run_end = k + 1
            while run_end < b and is_paused_flags[run_end - a] == state:
                run_end += 1
            if run_end - k >= min_pause_frames and k > cur_start:
                refined_ranges.append((cur_start, k))
                cur_start = k
            k = run_end
        refined_ranges.append((cur_start, b))

    # 3. Classifica cada tomada
    raw_shots: List[Dict[str, Any]] = []
    for r_idx, (a, b) in enumerate(refined_ranges):
        sub_samples = samples[a:b]
        if not sub_samples:
            continue
        seg_start = 0.0 if r_idx == 0 else float(sub_samples[0]["rel_t"])
        seg_end = round(clip_duration, 3) if r_idx == len(refined_ranges) - 1 else float(samples[b]["rel_t"])
        if seg_end <= seg_start + 0.05:
            continue

        tracks = _cluster_shot_faces(sub_samples, src_w, src_h)
        pip_tracks = [t for t in tracks if _is_pip_candidate(t["cx_frac"], t["cy_frac"], t["area_frac"]) and t["presence"] >= 0.35]
        main_tracks = [t for t in tracks if t not in pip_tracks]

        median_content_mot = float(np.median([s["content_mot"] for s in sub_samples]))
        median_pip_mot = float(np.median([s["pip_mot"] for s in sub_samples]))
        video_is_paused = (
            len(pip_tracks) >= 1
            and (seg_end - seg_start) >= PAUSE_MIN_DURATION_SECONDS
            and median_content_mot < PAUSE_FREEZE_MOTION_THRESH
            and median_pip_mot >= 1.1
        )

        # Filtra apenas rostos reais de cena principal (ignora objetos/miniaturas < 1.2% da tela ou < 18% do apresentador)
        real_main = [
            t for t in main_tracks
            if t["area_frac"] >= 0.012 and (not main_tracks or t["area_frac"] >= main_tracks[0]["area_frac"] * 0.18)
        ]

        # Caso 1: Criador cortou para câmera cheia para comentar (sem PiP ativa, 1 rosto principal grande >= 3.8%)
        if not pip_tracks and len(real_main) <= 1 and main_tracks and main_tracks[0]["area_frac"] >= 0.038:
            raw_shots.append({
                "start": seg_start,
                "end": seg_end,
                "mode": "face_track",
                "reason": "fullscreen_commentary",
                "box": _fullscreen_9_16_box_for_face(main_tracks[0], src_w, src_h, zoom_pip=False),
            })
            continue

        # Caso 2: Criador pausou o vídeo com a facecam no canto e está comentando!
        if video_is_paused:
            raw_shots.append({
                "start": seg_start,
                "end": seg_end,
                "mode": "face_track",
                "reason": "paused_video_commentary",
                "box": _fullscreen_9_16_box_for_face(pip_tracks[0], src_w, src_h, zoom_pip=True),
            })
            continue

        # Caso 3: React ativo com PiP no canto (vídeo rolando em cima + close na PiP embaixo!)
        if pip_tracks:
            pip_f = pip_tracks[0]
            content_f = real_main[0] if real_main else None
            t_box = _content_box_avoiding_facecam(pip_f, content_f, top_aspect, src_w, src_h)
            b_box = _face_zoom_box(pip_f, bot_aspect, src_w, src_h)
            if swap_split:
                t_box, b_box = b_box, t_box
            raw_shots.append({
                "start": seg_start,
                "end": seg_end,
                "mode": "split_top_bottom",
                "reason": "react_pip_active",
                "top_box": t_box,
                "bot_box": b_box,
            })
            continue

        # Caso 4: Podcast / 2 Pessoas reais na mesma cena
        if len(real_main) >= 2 and abs(real_main[0]["cx_frac"] - real_main[1]["cx_frac"]) >= 0.20:
            left_f, right_f = sorted(real_main[:2], key=lambda c: c["cx"])
            t_box = _face_zoom_box(left_f, top_aspect, src_w, src_h)
            b_box = _face_zoom_box(right_f, bot_aspect, src_w, src_h)
            if swap_split:
                t_box, b_box = b_box, t_box
            raw_shots.append({
                "start": seg_start,
                "end": seg_end,
                "mode": "split_top_bottom",
                "reason": "two_speakers",
                "top_box": t_box,
                "bot_box": b_box,
            })
            continue

        # Caso 5: 1 rosto moderado no vídeo (ex: corte p/ documentário sem PiP)
        if len(main_tracks) >= 1:
            raw_shots.append({
                "start": seg_start,
                "end": seg_end,
                "mode": "face_track",
                "reason": "single_speaker",
                "box": _fullscreen_9_16_box_for_face(main_tracks[0], src_w, src_h, zoom_pip=False),
            })
            continue

        # Caso 6: Cena sem rostos (mapa, imagem histórica, B-roll)
        raw_shots.append({
            "start": seg_start,
            "end": seg_end,
            "mode": "split_blur",
            "reason": "broll_wide",
            "box": _fullscreen_9_16_box_for_face(None, src_w, src_h),
        })

    if not raw_shots:
        return [{
            "start": 0.0,
            "end": round(clip_duration, 3),
            "mode": "face_track",
            "reason": "fallback",
            "box": _fullscreen_9_16_box_for_face(None, src_w, src_h),
        }]

    # 4. Histerese: absorve tomadas curtíssimas (< MIN_SHOT_SECONDS) na tomada vizinha para zero piscadas!
    merged: List[Dict[str, Any]] = []
    for shot in raw_shots:
        dur = shot["end"] - shot["start"]
        if merged and dur < MIN_SHOT_SECONDS:
            merged[-1]["end"] = shot["end"]
            continue
        if merged and merged[-1]["mode"] == shot["mode"]:
            # Se for o mesmo modo e caixas muito próximas, une num único segmento contínuo!
            if shot["mode"] == "face_track":
                b1, b2 = merged[-1]["box"], shot["box"]
                if abs(b1["x"] - b2["x"]) <= src_w * 0.08 and abs(b1["w"] - b2["w"]) <= src_w * 0.08:
                    merged[-1]["end"] = shot["end"]
                    continue
            elif shot["mode"] == "split_top_bottom":
                tb1, tb2 = merged[-1]["top_box"], shot["top_box"]
                bb1, bb2 = merged[-1]["bot_box"], shot["bot_box"]
                if abs(bb1["x"] - bb2["x"]) <= src_w * 0.08 and abs(bb1["y"] - bb2["y"]) <= src_h * 0.08 and abs(tb1["x"] - tb2["x"]) <= src_w * 0.12:
                    merged[-1]["end"] = shot["end"]
                    continue
            elif shot["mode"] == "split_blur":
                merged[-1]["end"] = shot["end"]
                continue
        merged.append(shot)

    # Se o primeiro segmento ficou curto demais (< MIN_SHOT_SECONDS) e há outro depois, cola no segundo
    if len(merged) >= 2 and (merged[0]["end"] - merged[0]["start"]) < MIN_SHOT_SECONDS:
        merged[1]["start"] = 0.0
        merged.pop(0)

    merged[0]["start"] = 0.0
    merged[-1]["end"] = round(clip_duration, 3)
    return merged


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
    """Planeja o enquadramento completo do clipe (Diretor Multi-Cena `auto_opus` ou modos fixos)."""
    meta = probe_video(video_path)
    src_w, src_h = int(meta["width"]), int(meta["height"])
    clip_duration = max(0.5, float(end_sec) - float(start_sec))
    is_landscape = src_w > src_h * 1.15

    ratio = max(0.35, min(0.65, float(split_ratio or 0.50)))
    top_out_h = round_to_even(out_h * ratio)
    bot_out_h = out_h - top_out_h
    top_aspect = out_w / float(max(2, top_out_h))
    bot_aspect = out_w / float(max(2, bot_out_h))

    # MODO 1: DIRETOR DINÂMICO INTELIGENTE (auto_opus) — alterna entre Cima/Baixo e Tela Cheia nas pausas/comentários!
    if crop_mode == "auto_opus" and is_landscape:
        samples = _analyze_timeline_samples(video_path, start_sec, end_sec, src_w, src_h, step_sec=0.25)
        segments = _build_dynamic_opus_segments(
            samples,
            clip_duration=clip_duration,
            src_w=src_w,
            src_h=src_h,
            top_aspect=top_aspect,
            bot_aspect=bot_aspect,
            swap_split=swap_split,
        )

        # Gera faixas de posição Y de legenda por trecho (50% nos trechos Cima/Baixo, None/padrão 76% nos trechos Tela Cheia!)
        caption_zones: List[Dict[str, float]] = []
        rep_top_box = _content_box_avoiding_facecam(None, None, top_aspect, src_w, src_h)
        rep_bot_box = _box_from_normalized({"cx": 0.82, "cy": 0.20, "zoom": 2.4}, bot_aspect, src_w, src_h)
        for seg in segments:
            if seg["mode"] == "split_top_bottom":
                caption_zones.append({"start": seg["start"], "end": seg["end"], "y_frac": ratio})
                rep_top_box = seg["top_box"]
                rep_bot_box = seg["bot_box"]
            else:
                caption_zones.append({"start": seg["start"], "end": seg["end"], "y_frac": 0.77})

        modes_present = {s["mode"] for s in segments}
        summary_kind = (
            "dynamic_mixed"
            if len(modes_present) > 1
            else (next(iter(modes_present)) if modes_present else "single")
        )

        return {
            "resolved_mode": "dynamic_timeline" if len(segments) > 1 else segments[0]["mode"],
            "sub_kind": summary_kind,
            "src_w": src_w,
            "src_h": src_h,
            "split_ratio": ratio,
            "top_out_h": top_out_h,
            "bot_out_h": bot_out_h,
            "segments": segments,
            "caption_zones": caption_zones,
            "top_box": rep_top_box,
            "bot_box": rep_bot_box,
            "top_norm": _box_to_normalized(rep_top_box, top_aspect, src_w, src_h),
            "bot_norm": _box_to_normalized(rep_bot_box, bot_aspect, src_w, src_h),
            "x": segments[0].get("box", rep_top_box)["x"],
            "y": segments[0].get("box", rep_top_box)["y"],
            "w": segments[0].get("box", rep_top_box)["w"],
            "h": segments[0].get("box", rep_top_box)["h"],
            "top_fit_16_9": bool(top_fit_16_9),
            "recommended_caption_y": ratio if summary_kind == "split_top_bottom" else None,
            "shot_count": len(segments),
        }

    # MODO 2: SPLIT-SCREEN FIXO (split_top_bottom) — com suporte a caixas manuais no Estúdio
    samples_light = (
        _analyze_timeline_samples(video_path, start_sec, end_sec, src_w, src_h, step_sec=0.5)
        if crop_mode in ("split_top_bottom", "face_track")
        else []
    )
    tracks = _cluster_shot_faces(samples_light, src_w, src_h) if samples_light else []

    if crop_mode == "split_top_bottom":
        pip_tracks = [t for t in tracks if _is_pip_candidate(t["cx_frac"], t["cy_frac"], t["area_frac"])]
        main_tracks = [t for t in tracks if t not in pip_tracks]

        if pip_tracks:
            auto_top = _content_box_avoiding_facecam(pip_tracks[0], main_tracks[0] if main_tracks else None, top_aspect, src_w, src_h)
            auto_bot = _face_zoom_box(pip_tracks[0], bot_aspect, src_w, src_h)
            sub_kind = "react_facecam"
        elif len(tracks) >= 2 and abs(tracks[0]["cx_frac"] - tracks[1]["cx_frac"]) >= 0.20:
            left_f, right_f = sorted(tracks[:2], key=lambda c: c["cx"])
            auto_top = _face_zoom_box(left_f, top_aspect, src_w, src_h)
            auto_bot = _face_zoom_box(right_f, bot_aspect, src_w, src_h)
            sub_kind = "two_speakers"
        elif len(tracks) == 1:
            auto_top = _content_box_avoiding_facecam(tracks[0], None, top_aspect, src_w, src_h)
            auto_bot = _face_zoom_box(tracks[0], bot_aspect, src_w, src_h)
            sub_kind = "single_split"
        else:
            auto_top = _content_box_avoiding_facecam(None, None, top_aspect, src_w, src_h)
            auto_bot = _box_from_normalized({"cx": 0.5, "cy": 0.55, "zoom": 1.8}, bot_aspect, src_w, src_h)
            sub_kind = "manual_split"

        if swap_split:
            auto_top, auto_bot = auto_bot, auto_top

        top_box = _box_from_normalized(top_box_manual, top_aspect, src_w, src_h) if top_box_manual else auto_top
        bot_box = _box_from_normalized(bottom_box_manual, bot_aspect, src_w, src_h) if bottom_box_manual else auto_bot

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
            "recommended_caption_y": ratio,
            "shot_count": 1,
        }

    # MODO 3: TELA CHEIA ÚNICA (face_track, split_blur, center)
    full_box = _fullscreen_9_16_box_for_face(tracks[0] if (crop_mode == "face_track" and tracks) else None, src_w, src_h)
    if manual_x_bias is not None:
        full_box["x"] = round_to_even(max(0.0, min(1.0, float(manual_x_bias))) * max(0, src_w - full_box["w"]))

    resolved_single = crop_mode if crop_mode != "auto_opus" else "center"
    return {
        "resolved_mode": resolved_single,
        "sub_kind": "single",
        "src_w": src_w,
        "src_h": src_h,
        "x": full_box["x"],
        "y": full_box["y"],
        "w": full_box["w"],
        "h": full_box["h"],
        "recommended_caption_y": None,
        "shot_count": 1,
    }


def compute_smart_crop_9_16(
    video_path: Path,
    start_sec: float,
    end_sec: float,
    crop_mode: str = "auto_opus",
    manual_x_bias: Optional[float] = None,
) -> Dict[str, Any]:
    return plan_clip_layout(
        video_path,
        start_sec,
        end_sec,
        crop_mode=crop_mode,
        manual_x_bias=manual_x_bias,
    )
