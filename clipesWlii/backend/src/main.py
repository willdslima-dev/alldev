"""API Principal FastAPI do ClipesWill — 100% Gratuito, Local e Sem Limites."""

from __future__ import annotations

import asyncio
import json
import shutil
import subprocess
import zipfile
from io import BytesIO
from pathlib import Path
from typing import Any, Dict, List, Optional
from uuid import uuid4

import aiofiles
from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .ai_analyzer import detect_ollama_status, ensure_ollama_running
from .config import (
    CLIPS_DIR,
    FONTS_DIR,
    GENERATED_DIR,
    PROJECT_ROOT,
    UPLOADS_DIR,
    VOICE_WORK_DIR,
    load_settings,
    save_settings,
)
from .db import (
    create_task,
    delete_clip_row,
    delete_task_row,
    get_clip,
    get_task,
    init_db,
    list_tasks,
    update_task,
)
from .downloader import fetch_url_metadata
from .ffmpeg_utils import get_ffmpeg_exe, run_ffmpeg
from .reframer import plan_clip_layout
from .templates import CAPTION_TEMPLATES, list_fonts
from .transcriber import load_cached_transcript
from .voice_generation import render_portrait_video, synthesize_voice, voice_engine_status
from .worker import (
    create_manual_clip_sync,
    enqueue_task,
    rerender_existing_clip_sync,
    restyle_all_task_clips_sync,
    subscribe_task_events,
    unsubscribe_task_events,
)

app = FastAPI(
    title="ClipesWill API",
    description="Estúdio pessoal e 100% gratuito de cortes virais 9:16 com IA local.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def _allow_private_network_access(request: Request, call_next):
    """Permite que o painel hospedado em HTTPS no GitHub Pages se conecte ao motor local http://127.0.0.1:8000."""
    if request.method == "OPTIONS" and request.headers.get("access-control-request-private-network") == "true":
        from fastapi.responses import Response
        resp = Response(status_code=204)
        resp.headers["Access-Control-Allow-Origin"] = "*"
        resp.headers["Access-Control-Allow-Methods"] = "*"
        resp.headers["Access-Control-Allow-Headers"] = "*"
        resp.headers["Access-Control-Allow-Private-Network"] = "true"
        return resp
    response = await call_next(request)
    response.headers["Access-Control-Allow-Private-Network"] = "true"
    return response

app.mount("/media/clips", StaticFiles(directory=str(CLIPS_DIR)), name="clips")
app.mount("/media/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")
app.mount("/media/fonts", StaticFiles(directory=str(FONTS_DIR)), name="fonts")
app.mount("/media/generated", StaticFiles(directory=str(GENERATED_DIR)), name="generated")


@app.on_event("startup")
def _on_startup() -> None:
    init_db()


class UrlPreviewRequest(BaseModel):
    url: str


class CreateUrlTaskRequest(BaseModel):
    url: str
    title: Optional[str] = None
    thumbnail_url: Optional[str] = None
    caption_template: str = "hormozi"
    crop_mode: str = "auto_opus"
    clip_length: str = "auto"
    resolution: str = "720p"
    max_clips: int = 6
    range_start: Optional[float] = None
    range_end: Optional[float] = None
    instructions: str = ""


class RerenderClipRequest(BaseModel):
    title: Optional[str] = None
    start_sec: Optional[float] = None
    end_sec: Optional[float] = None
    words: Optional[List[Dict[str, Any]]] = None
    template_id: Optional[str] = None
    crop_mode: Optional[str] = None
    manual_x_bias: Optional[float] = None
    split_ratio: Optional[float] = None
    swap_split: Optional[bool] = None
    top_box_manual: Optional[Dict[str, float]] = None
    bottom_box_manual: Optional[Dict[str, float]] = None
    top_fit_16_9: Optional[bool] = None
    show_hook_title: Optional[bool] = None
    include_captions: Optional[bool] = None
    resolution: Optional[str] = None
    font_override: Optional[str] = None
    font_size_override: Optional[int] = None
    position_y_override: Optional[float] = None
    primary_color_override: Optional[str] = None
    highlight_color_override: Optional[str] = None


class RestyleTaskRequest(BaseModel):
    crop_mode: str = "split_top_bottom"
    swap_split: bool = False
    top_fit_16_9: bool = False
    template_id: Optional[str] = None


class ManualClipRequest(BaseModel):
    title: str = "Corte Personalizado"
    start_sec: float
    end_sec: float
    template_id: Optional[str] = None
    crop_mode: Optional[str] = None
    resolution: Optional[str] = None
    show_hook_title: bool = True
    include_captions: bool = True


class PullOllamaRequest(BaseModel):
    model: str = "llama3.2:3b"


def _validate_clone_inputs(text: str, language: str) -> str:
    clean_text = text.strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Digite o texto que será falado.")
    if len(clean_text) > 2500:
        raise HTTPException(status_code=400, detail="O texto deve ter no máximo 2.500 caracteres.")
    if language not in {"pt", "en", "es"}:
        raise HTTPException(status_code=400, detail="Idioma não suportado. Escolha português, inglês ou espanhol.")
    return clean_text


async def _save_clone_upload(
    upload: UploadFile,
    destination: Path,
    allowed_extensions: set[str],
    max_bytes: int,
    label: str,
) -> Path:
    extension = Path(upload.filename or "").suffix.lower()
    if extension not in allowed_extensions:
        raise HTTPException(status_code=400, detail=f"Formato de {label} não suportado.")
    destination.parent.mkdir(parents=True, exist_ok=True)
    size = 0
    async with aiofiles.open(destination, "wb") as target:
        while chunk := await upload.read(1024 * 1024):
            size += len(chunk)
            if size > max_bytes:
                raise HTTPException(status_code=413, detail=f"{label.capitalize()} excede o limite permitido.")
            await target.write(chunk)
    if size == 0:
        destination.unlink(missing_ok=True)
        raise HTTPException(status_code=400, detail=f"O arquivo de {label} está vazio.")
    return destination


def _validate_portrait_image(path: Path) -> None:
    try:
        from PIL import Image

        with Image.open(path) as image:
            image.verify()
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Não foi possível ler a foto enviada.") from exc


@app.get("/api/health")
def api_health() -> Dict[str, Any]:
    ollama = detect_ollama_status()
    return {
        "status": "ok",
        "app": "ClipesWill",
        "free_unlimited": True,
        "ffmpeg_path": get_ffmpeg_exe(),
        "ollama": ollama,
        "settings": load_settings(),
    }


@app.get("/api/clone/status")
def api_clone_status() -> Dict[str, Any]:
    return {
        "voice": voice_engine_status(),
        "video": {
            "mode": "portrait_with_voice",
            "lip_sync": False,
            "message": "O vídeo usa a foto enviada com movimento suave e a voz gerada.",
        },
    }


@app.post("/api/clone/voice")
async def api_clone_voice(
    reference_audio: UploadFile = File(...),
    text: str = Form(...),
    language: str = Form("pt"),
    consent: bool = Form(...),
) -> Dict[str, Any]:
    if not consent:
        raise HTTPException(status_code=400, detail="Confirme que tem autorização para usar esta voz.")
    clean_text = _validate_clone_inputs(text, language)
    generation_id = uuid4().hex[:12]
    work_dir = VOICE_WORK_DIR / generation_id
    try:
        audio_path = await _save_clone_upload(
            reference_audio,
            work_dir / f"reference{Path(reference_audio.filename or '').suffix.lower()}",
            {".wav", ".mp3", ".m4a", ".ogg", ".flac"},
            20 * 1024 * 1024,
            "áudio de referência",
        )
        output_path = GENERATED_DIR / generation_id / "voice.wav"
        await asyncio.to_thread(synthesize_voice, audio_path, clean_text, language, output_path)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)
        await reference_audio.close()
    return {
        "id": generation_id,
        "audio_url": f"/media/generated/{generation_id}/voice.wav",
        "engine": "XTTS-v2",
        "language": language,
    }


@app.post("/api/clone/video")
async def api_clone_video(
    portrait: UploadFile = File(...),
    reference_audio: UploadFile = File(...),
    text: str = Form(...),
    language: str = Form("pt"),
    consent: bool = Form(...),
) -> Dict[str, Any]:
    if not consent:
        raise HTTPException(status_code=400, detail="Confirme que tem autorização para usar esta voz e imagem.")
    clean_text = _validate_clone_inputs(text, language)
    generation_id = uuid4().hex[:12]
    work_dir = VOICE_WORK_DIR / generation_id
    try:
        image_path = await _save_clone_upload(
            portrait,
            work_dir / f"portrait{Path(portrait.filename or '').suffix.lower()}",
            {".jpg", ".jpeg", ".png", ".webp"},
            15 * 1024 * 1024,
            "imagem",
        )
        _validate_portrait_image(image_path)
        audio_path = await _save_clone_upload(
            reference_audio,
            work_dir / f"reference{Path(reference_audio.filename or '').suffix.lower()}",
            {".wav", ".mp3", ".m4a", ".ogg", ".flac"},
            20 * 1024 * 1024,
            "áudio de referência",
        )
        output_dir = GENERATED_DIR / generation_id
        voice_path = output_dir / "voice.wav"
        video_path = output_dir / "portrait.mp4"

        def _generate() -> None:
            synthesize_voice(audio_path, clean_text, language, voice_path)
            render_portrait_video(image_path, voice_path, video_path)

        await asyncio.to_thread(_generate)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    finally:
        shutil.rmtree(work_dir, ignore_errors=True)
        await portrait.close()
        await reference_audio.close()
    return {
        "id": generation_id,
        "audio_url": f"/media/generated/{generation_id}/voice.wav",
        "video_url": f"/media/generated/{generation_id}/portrait.mp4",
        "engine": "XTTS-v2 + FFmpeg",
        "lip_sync": False,
    }


@app.get("/api/settings")
def api_get_settings() -> Dict[str, Any]:
    return {
        "settings": load_settings(),
        "ollama": detect_ollama_status(),
    }


@app.put("/api/settings")
def api_update_settings(payload: Dict[str, Any]) -> Dict[str, Any]:
    saved = save_settings(payload)
    return {
        "settings": saved,
        "ollama": detect_ollama_status(saved.get("ollama_base_url")),
    }


@app.post("/api/ollama/start")
def api_start_ollama() -> Dict[str, Any]:
    st = ensure_ollama_running()
    return {"ollama": st}


@app.post("/api/ollama/pull")
async def api_pull_ollama(req: PullOllamaRequest) -> Dict[str, Any]:
    st = await asyncio.to_thread(ensure_ollama_running)
    ollama_bin = Path("/Applications/Ollama.app/Contents/Resources/ollama")
    if not ollama_bin.exists():
        raise HTTPException(status_code=400, detail="Ollama.app não encontrado em /Applications.")

    def _pull() -> None:
        res = subprocess.run(
            [str(ollama_bin), "pull", req.model],
            capture_output=True,
            text=True,
            timeout=900,
        )
        if res.returncode != 0:
            raise RuntimeError(res.stderr or "Falha ao baixar modelo no Ollama.")

    try:
        await asyncio.to_thread(_pull)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc

    save_settings({"ollama_model": req.model})
    return {"ollama": detect_ollama_status(st.get("base_url")), "pulled": req.model}


@app.get("/api/templates")
def api_list_templates() -> Dict[str, Any]:
    return {
        "templates": list(CAPTION_TEMPLATES.values()),
        "fonts": list_fonts(),
    }


@app.post("/api/url/preview")
async def api_preview_url(req: UrlPreviewRequest) -> Dict[str, Any]:
    try:
        meta = await asyncio.to_thread(fetch_url_metadata, req.url.strip())
        return meta
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Não foi possível ler o link: {exc}") from exc


@app.post("/api/tasks/url")
def api_create_url_task(req: CreateUrlTaskRequest) -> Dict[str, Any]:
    url = req.url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="Informe uma URL válida.")
    task_id = uuid4().hex[:12]
    task = create_task({
        "id": task_id,
        "title": req.title or url,
        "source_type": "url",
        "source_url": url,
        "thumbnail_url": req.thumbnail_url or "",
        "caption_template": req.caption_template,
        "crop_mode": req.crop_mode,
        "clip_length": req.clip_length,
        "resolution": req.resolution,
        "max_clips": max(1, min(15, req.max_clips)),
        "range_start": req.range_start,
        "range_end": req.range_end,
        "instructions": req.instructions,
    })
    enqueue_task(task_id)
    return task


@app.post("/api/tasks/upload")
async def api_create_upload_task(
    file: UploadFile = File(...),
    caption_template: str = Form("hormozi"),
    crop_mode: str = Form("auto_opus"),
    clip_length: str = Form("auto"),
    resolution: str = Form("720p"),
    max_clips: int = Form(6),
    instructions: str = Form(""),
) -> Dict[str, Any]:
    filename = file.filename or "video.mp4"
    ext = Path(filename).suffix.lower() or ".mp4"
    if ext not in {".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi"}:
        raise HTTPException(status_code=400, detail="Formato não suportado. Envie MP4, MOV, MKV ou WEBM.")

    task_id = uuid4().hex[:12]
    dest_dir = UPLOADS_DIR / task_id
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_path = dest_dir / f"source{ext}"

    async with aiofiles.open(dest_path, "wb") as out_file:
        while chunk := await file.read(1024 * 1024):
            await out_file.write(chunk)

    clean_title = Path(filename).stem.replace("_", " ").replace("-", " ").strip() or "Vídeo Enviado"
    task = create_task({
        "id": task_id,
        "title": clean_title,
        "source_type": "upload",
        "source_path": str(dest_path),
        "caption_template": caption_template,
        "crop_mode": crop_mode,
        "clip_length": clip_length,
        "resolution": resolution,
        "max_clips": max(1, min(15, int(max_clips))),
        "instructions": instructions,
    })
    enqueue_task(task_id)
    return task


@app.get("/api/tasks")
def api_list_tasks() -> Dict[str, Any]:
    return {"tasks": list_tasks()}


@app.get("/api/tasks/{task_id}")
def api_get_task(task_id: str) -> Dict[str, Any]:
    task = get_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Projeto não encontrado.")
    if task.get("source_path"):
        sp = Path(task["source_path"])
        if sp.exists():
            try:
                rel = sp.relative_to(UPLOADS_DIR)
                task["source_video_url"] = f"/media/uploads/{rel.as_posix()}"
            except ValueError:
                pass
            cached = load_cached_transcript(sp)
            if cached:
                task["transcript_lines"] = cached.get("lines") or []
                task["language_code"] = cached.get("language_code") or ""
    return task


@app.post("/api/tasks/{task_id}/retry")
def api_retry_task(task_id: str) -> Dict[str, Any]:
    task = get_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Projeto não encontrado.")
    updated = update_task(
        task_id,
        status="queued",
        stage="queued",
        progress=2.0,
        message="Retomando processamento...",
        error_message="",
    )
    enqueue_task(task_id)
    return updated  # type: ignore[return-value]


@app.delete("/api/tasks/{task_id}")
def api_delete_task(task_id: str) -> Dict[str, Any]:
    deleted = delete_task_row(task_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Projeto não encontrado.")
    shutil.rmtree(UPLOADS_DIR / task_id, ignore_errors=True)
    shutil.rmtree(CLIPS_DIR / task_id, ignore_errors=True)
    return {"deleted": task_id}


@app.get("/api/tasks/{task_id}/events")
async def api_task_events(task_id: str):
    task = get_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Projeto não encontrado.")

    loop = asyncio.get_running_loop()
    queue = subscribe_task_events(task_id, loop)

    async def _event_generator():
        try:
            initial = get_task(task_id)
            if initial:
                yield f"data: {json.dumps({'type': 'task_update', 'task': initial}, ensure_ascii=False)}\n\n"
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
                    t_state = event.get("task", {}).get("status")
                    if t_state in ("completed", "error"):
                        break
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            unsubscribe_task_events(task_id, queue)

    return StreamingResponse(
        _event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/api/tasks/{task_id}/zip")
def api_download_task_zip(task_id: str):
    task = get_task(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Projeto não encontrado.")
    clips = task.get("clips") or []
    if not clips:
        raise HTTPException(status_code=400, detail="Nenhum clipe gerado ainda.")

    mem_zip = BytesIO()
    with zipfile.ZipFile(mem_zip, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for idx, clip in enumerate(clips):
            mp4_path = CLIPS_DIR / clip["file_rel"]
            if mp4_path.exists():
                safe_name = "".join(c if c.isalnum() or c in " -_" else "" for c in clip["title"]).strip()[:45]
                arcname = f"{idx + 1:02d}_{safe_name or 'corte'}.mp4"
                zf.write(mp4_path, arcname=arcname)
    mem_zip.seek(0)
    return StreamingResponse(
        mem_zip,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="clipeswill_{task_id}.zip"'},
    )


@app.post("/api/tasks/{task_id}/clips/manual")
async def api_create_manual_clip(task_id: str, req: ManualClipRequest) -> Dict[str, Any]:
    try:
        clip = await asyncio.to_thread(create_manual_clip_sync, task_id, req.model_dump())
        return clip
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.post("/api/clips/{clip_id}/rerender")
async def api_rerender_clip(clip_id: str, req: RerenderClipRequest) -> Dict[str, Any]:
    # Permite enviar None explícito em campos resetáveis (position_y_override, top_box_manual, etc.)
    updates = req.model_dump(exclude_unset=True)
    try:
        updated = await asyncio.to_thread(rerender_existing_clip_sync, clip_id, updates)
        return updated
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.get("/api/clips/{clip_id}/source-frame")
def api_clip_source_frame(clip_id: str, offset: float = 1.5):
    """Extrai um quadro 16:9 original do trecho para o Inspetor Visual Cima/Baixo no Estúdio."""
    clip = get_clip(clip_id)
    if not clip:
        raise HTTPException(status_code=404, detail="Clipe não encontrado.")
    task = get_task(clip["task_id"])
    if not task or not task.get("source_path"):
        raise HTTPException(status_code=404, detail="Vídeo original não encontrado.")
    src_video = Path(task["source_path"])
    if not src_video.exists():
        raise HTTPException(status_code=404, detail="Arquivo de vídeo original ausente.")

    target_t = min(float(clip["end_sec"]) - 0.1, float(clip["start_sec"]) + max(0.0, offset))
    frame_jpg = CLIPS_DIR / clip["task_id"] / f"srcframe_{clip_id}_{int(target_t * 10)}.jpg"
    if not frame_jpg.exists():
        frame_jpg.parent.mkdir(parents=True, exist_ok=True)
        run_ffmpeg(
            [
                "-y",
                "-ss", f"{max(0.0, target_t):.2f}",
                "-i", str(src_video),
                "-frames:v", "1",
                "-vf", "scale=960:-2",
                "-q:v", "3",
                str(frame_jpg),
            ],
            timeout=30,
        )
    if not frame_jpg.exists():
        raise HTTPException(status_code=500, detail="Falha ao extrair quadro original.")
    return FileResponse(str(frame_jpg), media_type="image/jpeg")


@app.get("/api/clips/{clip_id}/layout-plan")
async def api_clip_layout_plan(clip_id: str, crop_mode: str = "split_top_bottom", swap_split: bool = False) -> Dict[str, Any]:
    """Calcula as coordenadas automáticas (top_norm / bot_norm) dos rostos neste clipe."""
    clip = get_clip(clip_id)
    if not clip:
        raise HTTPException(status_code=404, detail="Clipe não encontrado.")
    task = get_task(clip["task_id"])
    if not task or not task.get("source_path"):
        raise HTTPException(status_code=404, detail="Vídeo original não encontrado.")
    src_video = Path(task["source_path"])
    plan = await asyncio.to_thread(
        plan_clip_layout,
        src_video,
        float(clip["start_sec"]),
        float(clip["end_sec"]),
        crop_mode=crop_mode,
        swap_split=swap_split,
    )
    return plan


@app.post("/api/tasks/{task_id}/restyle-all")
async def api_restyle_all_clips(task_id: str, req: RestyleTaskRequest) -> Dict[str, Any]:
    updates: Dict[str, Any] = {
        "crop_mode": req.crop_mode,
        "swap_split": req.swap_split,
        "top_fit_16_9": req.top_fit_16_9,
        "top_box_manual": None,
        "bottom_box_manual": None,
        "position_y_override": None,
    }
    if req.template_id:
        updates["template_id"] = req.template_id
    try:
        return await asyncio.to_thread(restyle_all_task_clips_sync, task_id, updates)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@app.delete("/api/clips/{clip_id}")
def api_delete_clip(clip_id: str) -> Dict[str, Any]:
    existing = get_clip(clip_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Clipe não encontrado.")
    mp4_path = CLIPS_DIR / existing["file_rel"]
    mp4_path.unlink(missing_ok=True)
    mp4_path.with_suffix(".ass").unlink(missing_ok=True)
    mp4_path.with_suffix(".jpg").unlink(missing_ok=True)
    delete_clip_row(clip_id)
    return {"deleted": clip_id}


_FRONTEND_DIST = PROJECT_ROOT / "frontend" / "dist"
if _FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=str(_FRONTEND_DIST / "assets")), name="frontend_assets")

    @app.get("/")
    def serve_spa_index():
        return FileResponse(str(_FRONTEND_DIST / "index.html"))

