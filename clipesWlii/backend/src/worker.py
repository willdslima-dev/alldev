"""Worker Assíncrono Local + Event Bus SSE em Memória — substitui Redis + ARQ sem dependências externas."""

from __future__ import annotations

import asyncio
import logging
import threading
import traceback
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Dict, List, Optional
from uuid import uuid4

from .ai_analyzer import analyze_transcript_for_clips
from .config import CLIPS_DIR, UPLOADS_DIR
from .db import get_clip, get_task, insert_clip, update_clip, update_task
from .downloader import download_video_from_url
from .ffmpeg_utils import extract_thumbnail, probe_video
from .renderer import render_vertical_clip
from .transcriber import load_cached_transcript, transcribe_video

logger = logging.getLogger("clipeswill.worker")

_EXECUTOR = ThreadPoolExecutor(max_workers=2, thread_name_prefix="clipeswill-job")
_SUBSCRIBERS_LOCK = threading.Lock()
_SUBSCRIBERS: Dict[str, List[tuple[asyncio.AbstractEventLoop, asyncio.Queue]]] = {}


def subscribe_task_events(task_id: str, loop: asyncio.AbstractEventLoop) -> asyncio.Queue:
    q: asyncio.Queue = asyncio.Queue(maxsize=100)
    with _SUBSCRIBERS_LOCK:
        _SUBSCRIBERS.setdefault(task_id, []).append((loop, q))
    return q


def unsubscribe_task_events(task_id: str, q: asyncio.Queue) -> None:
    with _SUBSCRIBERS_LOCK:
        items = _SUBSCRIBERS.get(task_id, [])
        _SUBSCRIBERS[task_id] = [(lp, queue) for lp, queue in items if queue is not q]


def _publish(task_id: str, payload: Dict[str, Any]) -> None:
    with _SUBSCRIBERS_LOCK:
        listeners = list(_SUBSCRIBERS.get(task_id, []))
    for loop, q in listeners:
        try:
            loop.call_soon_threadsafe(
                lambda queue=q, data=payload: queue.put_nowait(data) if not queue.full() else None
            )
        except Exception:
            pass


def _emit_progress(
    task_id: str,
    *,
    status: str = "processing",
    stage: str,
    progress: float,
    message: str,
    extra_fields: Optional[Dict[str, Any]] = None,
) -> None:
    fields: Dict[str, Any] = {
        "status": status,
        "stage": stage,
        "progress": round(min(100.0, max(0.0, progress)), 1),
        "message": message,
    }
    if extra_fields:
        fields.update(extra_fields)
    updated = update_task(task_id, **fields)
    if updated:
        _publish(task_id, {"type": "task_update", "task": updated})


def enqueue_task(task_id: str) -> None:
    _EXECUTOR.submit(_process_task_pipeline, task_id)


def _process_task_pipeline(task_id: str) -> None:
    task = get_task(task_id)
    if not task:
        return

    try:
        task_upload_dir = UPLOADS_DIR / task_id
        task_clips_dir = CLIPS_DIR / task_id
        task_upload_dir.mkdir(parents=True, exist_ok=True)
        task_clips_dir.mkdir(parents=True, exist_ok=True)

        # ETAPA 1: Aquisição do vídeo (URL ou Upload) — reaproveita arquivo já baixado em caso de retry!
        existing_source = Path(task["source_path"]) if task.get("source_path") else None
        if existing_source and existing_source.exists() and existing_source.stat().st_size > 1024:
            video_path = existing_source
            meta = probe_video(video_path)
            _emit_progress(
                task_id,
                stage="download",
                progress=25.0,
                message="Vídeo já disponível em disco — avançando para transcrição!",
                extra_fields={"source_duration": float(meta["duration"] or task.get("source_duration") or 0.0)},
            )
        elif task["source_type"] == "url":
            _emit_progress(
                task_id,
                stage="download",
                progress=3.0,
                message="Conectando à fonte de vídeo com yt-dlp...",
            )
            dl_info = download_video_from_url(
                task["source_url"],
                task_upload_dir,
                start_sec=task.get("range_start"),
                end_sec=task.get("range_end"),
                progress_cb=lambda pct, msg: _emit_progress(
                    task_id,
                    stage="download",
                    progress=3.0 + pct * 0.22,
                    message=msg,
                ),
            )
            video_path = Path(dl_info["video_path"])
            meta = probe_video(video_path)
            thumb_url = dl_info.get("thumbnail") or task.get("thumbnail_url") or ""
            if not thumb_url:
                local_thumb = task_upload_dir / "source_thumb.jpg"
                if extract_thumbnail(video_path, local_thumb, 1.0):
                    thumb_url = f"/media/uploads/{task_id}/source_thumb.jpg"

            _emit_progress(
                task_id,
                stage="download",
                progress=25.0,
                message="Vídeo pronto para transcrição!",
                extra_fields={
                    "title": dl_info.get("title") or task["title"],
                    "source_path": str(video_path),
                    "source_duration": float(meta["duration"] or dl_info.get("duration") or 0.0),
                    "thumbnail_url": thumb_url,
                },
            )
        else:
            video_path = Path(task["source_path"])
            if not video_path.exists():
                raise RuntimeError("Arquivo de vídeo enviado não encontrado em disco.")
            meta = probe_video(video_path)
            local_thumb = task_upload_dir / "source_thumb.jpg"
            thumb_url = task.get("thumbnail_url") or ""
            if not thumb_url and extract_thumbnail(video_path, local_thumb, min(1.5, meta["duration"] * 0.2)):
                thumb_url = f"/media/uploads/{task_id}/source_thumb.jpg"
            _emit_progress(
                task_id,
                stage="download",
                progress=20.0,
                message="Arquivo validado com sucesso!",
                extra_fields={
                    "source_duration": float(meta["duration"]),
                    "thumbnail_url": thumb_url,
                },
            )

        refreshed = get_task(task_id) or task
        source_duration = float(refreshed.get("source_duration") or meta.get("duration") or 0.0)

        # ETAPA 2: Transcrição word-level 100% gratuita
        _emit_progress(
            task_id,
            stage="transcribe",
            progress=26.0,
            message="Iniciando transcrição sincronizada palavra por palavra...",
        )
        transcript_data = transcribe_video(
            video_path,
            source_url=refreshed.get("source_url") or None,
            range_start=refreshed.get("range_start"),
            range_end=refreshed.get("range_end"),
            duration_sec=source_duration,
            progress_cb=lambda pct, msg: _emit_progress(
                task_id,
                stage="transcribe",
                progress=26.0 + pct * 0.30,
                message=msg,
            ),
        )

        # ETAPA 3: Seleção de cortes virais + Virality Score
        _emit_progress(
            task_id,
            stage="analyze",
            progress=58.0,
            message="Identificando os ganchos mais virais e pontuando retenção...",
        )
        analysis = analyze_transcript_for_clips(
            transcript_data,
            source_duration=source_duration,
            clip_length=refreshed.get("clip_length") or "auto",
            max_clips=int(refreshed.get("max_clips") or 6),
            instructions=refreshed.get("instructions") or None,
            progress_cb=lambda pct, msg: _emit_progress(
                task_id,
                stage="analyze",
                progress=58.0 + pct * 0.14,
                message=msg,
            ),
        )

        segments = analysis.get("segments") or []
        if not segments:
            raise RuntimeError("Nenhum segmento de fala pôde ser extraído deste vídeo.")

        update_task(
            task_id,
            summary=analysis.get("summary") or "",
            key_topics=analysis.get("key_topics") or [],
            engine_used=analysis.get("engine_used") or "heuristic-local",
        )

        # ETAPA 4: Renderização 9:16 com enquadramento facial / Split-Screen Opus + legendas dinâmicas
        total_segs = len(segments)
        template_id = refreshed.get("caption_template") or "hormozi"
        crop_mode = refreshed.get("crop_mode") or "auto_opus"
        resolution = refreshed.get("resolution") or "720p"

        for idx, seg in enumerate(segments):
            base_pct = 72.0 + (idx / max(1, total_segs)) * 27.0
            _emit_progress(
                task_id,
                stage="render",
                progress=base_pct,
                message=f"Renderizando clipe {idx + 1}/{total_segs} em 9:16 ({seg['hook_title']})...",
            )

            clip_id = uuid4().hex[:12]
            file_rel = f"{task_id}/clip_{idx + 1:02d}_{clip_id}.mp4"
            output_mp4 = CLIPS_DIR / file_rel

            render_res = render_vertical_clip(
                source_video=video_path,
                output_mp4=output_mp4,
                start_sec=float(seg["start_sec"]),
                end_sec=float(seg["end_sec"]),
                transcript_data=transcript_data,
                template_id=template_id,
                crop_mode=crop_mode,
                hook_title=seg.get("hook_title"),
                show_hook_title=True,
                include_captions=True,
                resolution=resolution,
            )

            style_state = {
                "template_id": template_id,
                "crop_mode": crop_mode,
                "manual_x_bias": None,
                "split_ratio": 0.50,
                "swap_split": False,
                "top_box_manual": None,
                "bottom_box_manual": None,
                "top_fit_16_9": False,
                "last_layout": render_res.get("layout"),
                "show_hook_title": True,
                "include_captions": True,
                "resolution": resolution,
                "font_override": None,
                "font_size_override": None,
                "position_y_override": None,
                "primary_color_override": None,
                "highlight_color_override": None,
            }

            thumb_rel = ""
            if render_res.get("thumbnail_path"):
                thumb_rel = f"{task_id}/{Path(render_res['thumbnail_path']).name}"

            insert_clip({
                "id": clip_id,
                "task_id": task_id,
                "clip_index": idx + 1,
                "title": seg.get("hook_title") or f"Corte #{idx + 1}",
                "start_sec": float(seg["start_sec"]),
                "end_sec": float(seg["end_sec"]),
                "duration": float(render_res["duration"]),
                "text": seg.get("text") or "",
                "reasoning": seg.get("reasoning") or "",
                "virality": seg.get("virality") or {},
                "words": render_res.get("words") or [],
                "style": style_state,
                "file_rel": file_rel,
                "thumb_rel": thumb_rel,
            })

            # Notifica a UI imediatamente conforme cada clipe fica pronto!
            _emit_progress(
                task_id,
                stage="render",
                progress=72.0 + ((idx + 1) / max(1, total_segs)) * 27.0,
                message=f"Clipe {idx + 1}/{total_segs} pronto!",
            )

        _emit_progress(
            task_id,
            status="completed",
            stage="done",
            progress=100.0,
            message=f"Concluído! {total_segs} clipes virais prontos sem marca d'água.",
        )

    except Exception as exc:
        logger.error("Erro no pipeline da task %s: %s\n%s", task_id, exc, traceback.format_exc())
        _emit_progress(
            task_id,
            status="error",
            stage="error",
            progress=100.0,
            message=f"Erro no processamento: {exc}",
            extra_fields={"error_message": str(exc)},
        )


def rerender_existing_clip_sync(clip_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
    """Re-renderiza um clipe no Estúdio de Edição aplicando novo corte, título, palavras ou estilo."""
    clip = get_clip(clip_id)
    if not clip:
        raise ValueError("Clipe não encontrado.")
    task = get_task(clip["task_id"])
    if not task or not task.get("source_path"):
        raise ValueError("Vídeo original da tarefa não encontrado.")

    source_video = Path(task["source_path"])
    if not source_video.exists():
        raise ValueError("Arquivo de vídeo fonte foi removido do disco.")

    transcript_data = load_cached_transcript(source_video)

    new_start = float(updates.get("start_sec", clip["start_sec"]))
    new_end = float(updates.get("end_sec", clip["end_sec"]))
    if new_end <= new_start + 0.5:
        raise ValueError("O tempo final precisa ser pelo menos 0.5s maior que o inicial.")

    bounds_changed = (abs(new_start - float(clip["start_sec"])) > 0.05) or (abs(new_end - float(clip["end_sec"])) > 0.05)
    custom_words = updates.get("words")
    if custom_words is None and not bounds_changed:
        custom_words = clip.get("words")

    new_title = str(updates.get("title") if updates.get("title") is not None else clip["title"]).strip()

    style = dict(clip.get("style") or {})
    for key in (
        "template_id",
        "crop_mode",
        "manual_x_bias",
        "split_ratio",
        "swap_split",
        "top_box_manual",
        "bottom_box_manual",
        "top_fit_16_9",
        "show_hook_title",
        "include_captions",
        "resolution",
        "font_override",
        "font_size_override",
        "position_y_override",
        "primary_color_override",
        "highlight_color_override",
    ):
        if key in updates:
            style[key] = updates[key]

    output_mp4 = CLIPS_DIR / clip["file_rel"]
    render_res = render_vertical_clip(
        source_video=source_video,
        output_mp4=output_mp4,
        start_sec=new_start,
        end_sec=new_end,
        transcript_data=transcript_data,
        custom_words=custom_words,
        template_id=style.get("template_id") or "hormozi",
        crop_mode=style.get("crop_mode") or "auto_opus",
        manual_x_bias=style.get("manual_x_bias"),
        split_ratio=float(style.get("split_ratio") or 0.50),
        swap_split=bool(style.get("swap_split", False)),
        top_box_manual=style.get("top_box_manual"),
        bottom_box_manual=style.get("bottom_box_manual"),
        top_fit_16_9=bool(style.get("top_fit_16_9", False)),
        hook_title=new_title,
        show_hook_title=bool(style.get("show_hook_title", True)),
        include_captions=bool(style.get("include_captions", True)),
        resolution=style.get("resolution") or "720p",
        font_override=style.get("font_override"),
        font_size_override=style.get("font_size_override"),
        position_y_override=style.get("position_y_override"),
        primary_color_override=style.get("primary_color_override"),
        highlight_color_override=style.get("highlight_color_override"),
    )
    style["last_layout"] = render_res.get("layout")

    rendered_words = render_res.get("words") or []
    updated_text = " ".join(w["text"] for w in rendered_words) if rendered_words else clip.get("text", "")

    updated_clip = update_clip(
        clip_id,
        title=new_title or clip["title"],
        start_sec=round(new_start, 2),
        end_sec=round(new_end, 2),
        duration=float(render_res["duration"]),
        text=updated_text,
        words=rendered_words,
        style=style,
    )
    return updated_clip  # type: ignore[return-value]


def create_manual_clip_sync(task_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
    """Cria um corte manual personalizado a partir de qualquer trecho do vídeo original."""
    task = get_task(task_id)
    if not task or not task.get("source_path"):
        raise ValueError("Tarefa ou vídeo fonte não encontrado.")
    source_video = Path(task["source_path"])
    if not source_video.exists():
        raise ValueError("Arquivo de vídeo original não está disponível.")

    start_sec = max(0.0, float(payload["start_sec"]))
    end_sec = float(payload["end_sec"])
    if end_sec <= start_sec + 1.0:
        raise ValueError("Selecione um intervalo de pelo menos 1 segundo.")

    transcript_data = load_cached_transcript(source_video)
    template_id = payload.get("template_id") or task.get("caption_template") or "hormozi"
    crop_mode = payload.get("crop_mode") or task.get("crop_mode") or "face_track"
    resolution = payload.get("resolution") or task.get("resolution") or "720p"
    title = (payload.get("title") or "Corte Personalizado").strip()

    existing_count = len(task.get("clips") or [])
    clip_id = uuid4().hex[:12]
    file_rel = f"{task_id}/clip_{existing_count + 1:02d}_{clip_id}.mp4"
    output_mp4 = CLIPS_DIR / file_rel

    render_res = render_vertical_clip(
        source_video=source_video,
        output_mp4=output_mp4,
        start_sec=start_sec,
        end_sec=end_sec,
        transcript_data=transcript_data,
        template_id=template_id,
        crop_mode=crop_mode,
        hook_title=title,
        show_hook_title=bool(payload.get("show_hook_title", True)),
        include_captions=bool(payload.get("include_captions", True)),
        resolution=resolution,
    )

    thumb_rel = ""
    if render_res.get("thumbnail_path"):
        thumb_rel = f"{task_id}/{Path(render_res['thumbnail_path']).name}"

    words = render_res.get("words") or []
    clip_record = insert_clip({
        "id": clip_id,
        "task_id": task_id,
        "clip_index": existing_count + 1,
        "title": title,
        "start_sec": round(start_sec, 2),
        "end_sec": round(end_sec, 2),
        "duration": float(render_res["duration"]),
        "text": " ".join(w["text"] for w in words),
        "reasoning": "Corte manual selecionado pelo criador no ClipesWill Studio.",
        "virality": {
            "hook_score": 22,
            "engagement_score": 21,
            "value_score": 21,
            "shareability_score": 21,
            "total_score": 85,
            "hook_type": "custom",
        },
        "words": words,
        "style": {
            "template_id": template_id,
            "crop_mode": crop_mode,
            "manual_x_bias": None,
            "show_hook_title": bool(payload.get("show_hook_title", True)),
            "include_captions": bool(payload.get("include_captions", True)),
            "resolution": resolution,
        },
        "file_rel": file_rel,
        "thumb_rel": thumb_rel,
    })
    return clip_record


def restyle_all_task_clips_sync(task_id: str, updates: Dict[str, Any]) -> Dict[str, Any]:
    """Re-renderiza todos os clipes de uma tarefa com um novo modo de enquadramento (ex: Cima & Baixo OpusClip)."""
    task = get_task(task_id)
    if not task:
        raise ValueError("Projeto não encontrado.")
    clips = task.get("clips") or []
    for cl in clips:
        rerender_existing_clip_sync(cl["id"], updates)
    if "crop_mode" in updates and updates["crop_mode"]:
        update_task(task_id, crop_mode=updates["crop_mode"])
    return get_task(task_id)  # type: ignore[return-value]

