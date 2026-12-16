"""Servidor FastAPI principal do Estúdio Clone."""

from __future__ import annotations

try:
    import truststore

    truststore.inject_into_ssl()
except Exception:
    pass

import asyncio
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .config import (
    AVATARS_DIR,
    DATA_DIR,
    FRONTEND_DIR,
    OUTPUT_DIR,
    TEMP_DIR,
    VOICES_DIR,
    detect_hardware,
    ensure_env_file,
    load_settings,
    save_settings,
)
from .db import (
    add_avatar,
    add_history_item,
    add_voice,
    delete_avatar,
    delete_history_item,
    delete_voice,
    get_avatar,
    get_history_item,
    get_voice,
    init_db,
    list_avatars,
    list_history,
    list_voices,
)
from .jobs import job_manager
from .media_utils import (
    convert_uploaded_audio_to_wav_mp3,
    get_ffmpeg_exe,
    normalize_avatar_video,
    normalize_voice_sample,
)
from .video_engine import generate_cloned_video
from .voice_engine import analyze_voice_profile, generate_cloned_narration

_HW_CACHE: Optional[Dict[str, Any]] = None


def get_hardware_info() -> Dict[str, Any]:
    global _HW_CACHE
    if _HW_CACHE is None:
        ff_exe = get_ffmpeg_exe()
        _HW_CACHE = detect_hardware(ffmpeg_path=ff_exe)
    return _HW_CACHE


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    hw = get_hardware_info()
    ensure_env_file(default_mode="local")
    # Se não houver GPU NVIDIA forte e o motor local ainda estiver em xtts sem cache, mantém fallback inteligente
    if not hw.get("strong_nvidia"):
        cur = load_settings()
        if not cur.get("LOCAL_VOICE_ENGINE"):
            save_settings({"LOCAL_VOICE_ENGINE": "instant"})
    job_manager.bind_loop(asyncio.get_running_loop())
    yield


app = FastAPI(
    title="Estúdio Clone",
    description="Clonagem de Voz e Vídeo com Fundo Desfocado e Lip-Sync",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _slugify(text: str, fallback: str = "item") -> str:
    clean = re.sub(r"[^a-zA-Z0-9_-]+", "_", text.strip().lower()).strip("_")
    return clean[:36] or fallback


def _enrich_voice(v: Dict[str, Any]) -> Dict[str, Any]:
    d = dict(v)
    wav_p = Path(d["sample_wav"])
    try:
        rel = wav_p.relative_to(DATA_DIR)
        d["audio_url"] = f"/media/{rel.as_posix()}"
    except Exception:
        d["audio_url"] = ""
    return d


def _enrich_avatar(a: Dict[str, Any]) -> Dict[str, Any]:
    d = dict(a)
    for field, out_key in (("video_file", "video_url"), ("thumb_file", "thumb_url")):
        p = Path(d[field])
        try:
            rel = p.relative_to(DATA_DIR)
            d[out_key] = f"/media/{rel.as_posix()}"
        except Exception:
            d[out_key] = ""
    return d


def _enrich_history(h: Dict[str, Any]) -> Dict[str, Any]:
    d = dict(h)
    d["mp3_url"] = f"/output/{d['mp3_file']}" if d.get("mp3_file") else ""
    d["wav_url"] = f"/output/{d['wav_file']}" if d.get("wav_file") else ""
    d["mp4_url"] = f"/output/{d['mp4_file']}" if d.get("mp4_file") else ""
    d["thumb_url"] = f"/output/{d['thumb_file']}" if d.get("thumb_file") else ""
    d["mp3_download"] = f"/download/{d['mp3_file']}" if d.get("mp3_file") else ""
    d["wav_download"] = f"/download/{d['wav_file']}" if d.get("wav_file") else ""
    d["mp4_download"] = f"/download/{d['mp4_file']}" if d.get("mp4_file") else ""
    return d


# ==============================================================================
# ROTAS DE SISTEMA E CONFIGURAÇÕES (.ENV)
# ==============================================================================
@app.get("/api/health")
def api_health() -> Dict[str, Any]:
    return {"status": "ok", "app": "Estúdio Clone"}


@app.get("/api/system")
def api_system() -> Dict[str, Any]:
    return {
        "hardware": get_hardware_info(),
        "settings": load_settings(),
        "output_dir": str(OUTPUT_DIR),
    }


class SettingsPayload(BaseModel):
    EXECUTION_MODE: Optional[str] = None
    LOCAL_VOICE_ENGINE: Optional[str] = None
    API_VOICE_PROVIDER: Optional[str] = None
    API_LIPSYNC_PROVIDER: Optional[str] = None
    ELEVENLABS_API_KEY: Optional[str] = None
    FISH_AUDIO_API_KEY: Optional[str] = None
    FISH_AUDIO_MODEL_ID: Optional[str] = None
    SYNCLABS_API_KEY: Optional[str] = None
    HEYGEN_API_KEY: Optional[str] = None


@app.post("/api/settings")
def api_save_settings(payload: SettingsPayload) -> Dict[str, Any]:
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    saved = save_settings(updates)
    return {"ok": True, "settings": saved}


@app.post("/api/open-output-folder")
def api_open_output_folder() -> Dict[str, Any]:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    try:
        if sys.platform == "darwin":
            subprocess.Popen(["open", str(OUTPUT_DIR)])
        elif sys.platform.startswith("win"):
            os.startfile(str(OUTPUT_DIR))  # type: ignore[attr-defined]
        else:
            subprocess.Popen(["xdg-open", str(OUTPUT_DIR)])
        return {"ok": True}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Não foi possível abrir a pasta: {exc}")


# ==============================================================================
# ABA 1 — MEUS CLONES (VOZES E AVATARES)
# ==============================================================================
@app.get("/api/voices")
def api_list_voices() -> Dict[str, Any]:
    items = [_enrich_voice(v) for v in list_voices() if Path(v["sample_wav"]).exists()]
    return {"voices": items}


@app.post("/api/voices")
async def api_create_voice(
    name: str = Form(...),
    file: UploadFile = File(...),
) -> Dict[str, Any]:
    clean_name = name.strip() or "Minha Voz"
    voice_id = f"voz_{int(time.time())}_{uuid.uuid4().hex[:6]}"
    v_dir = VOICES_DIR / voice_id
    v_dir.mkdir(parents=True, exist_ok=True)

    ext = Path(file.filename or "amostra.wav").suffix.lower() or ".wav"
    orig_path = v_dir / f"original{ext}"
    norm_wav = v_dir / "sample_24k.wav"

    content = await file.read()
    if len(content) < 500:
        shutil.rmtree(v_dir, ignore_errors=True)
        raise HTTPException(status_code=400, detail="O arquivo de áudio enviado está vazio ou muito curto.")

    orig_path.write_bytes(content)
    try:
        duration = normalize_voice_sample(orig_path, norm_wav)
        if duration < 1.2:
            raise RuntimeError("Grave ou envie pelo menos 2 segundos de fala clara.")
        # Pré-aquece análise de timbre em background
        analyze_voice_profile(norm_wav)
    except Exception as exc:
        shutil.rmtree(v_dir, ignore_errors=True)
        raise HTTPException(status_code=400, detail=str(exc))

    created = add_voice(
        voice_id=voice_id,
        name=clean_name,
        sample_wav=str(norm_wav),
        original_file=str(orig_path),
        duration_sec=round(duration, 2),
    )
    return {"ok": True, "voice": _enrich_voice(created)}


@app.delete("/api/voices/{voice_id}")
def api_delete_voice(voice_id: str) -> Dict[str, Any]:
    deleted = delete_voice(voice_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Perfil de voz não encontrado.")
    v_dir = VOICES_DIR / voice_id
    if v_dir.exists():
        shutil.rmtree(v_dir, ignore_errors=True)
    return {"ok": True}


@app.get("/api/avatars")
def api_list_avatars() -> Dict[str, Any]:
    items = [_enrich_avatar(a) for a in list_avatars() if Path(a["video_file"]).exists()]
    return {"avatars": items}


@app.post("/api/avatars")
async def api_create_avatar(
    name: str = Form(...),
    file: UploadFile = File(...),
) -> Dict[str, Any]:
    clean_name = name.strip() or "Meu Vídeo Base"
    avatar_id = f"avatar_{int(time.time())}_{uuid.uuid4().hex[:6]}"
    a_dir = AVATARS_DIR / avatar_id
    a_dir.mkdir(parents=True, exist_ok=True)

    ext = Path(file.filename or "video.mp4").suffix.lower() or ".mp4"
    raw_vid = a_dir / f"upload{ext}"
    norm_mp4 = a_dir / "base.mp4"
    thumb_jpg = a_dir / "thumb.jpg"

    content = await file.read()
    if len(content) < 2000:
        shutil.rmtree(a_dir, ignore_errors=True)
        raise HTTPException(status_code=400, detail="O arquivo de vídeo enviado é inválido.")

    raw_vid.write_bytes(content)
    try:
        info = normalize_avatar_video(raw_vid, norm_mp4, thumb_jpg)
        if raw_vid != norm_mp4:
            raw_vid.unlink(missing_ok=True)
    except Exception as exc:
        shutil.rmtree(a_dir, ignore_errors=True)
        raise HTTPException(status_code=400, detail=str(exc))

    created = add_avatar(
        avatar_id=avatar_id,
        name=clean_name,
        video_file=str(norm_mp4),
        thumb_file=str(thumb_jpg),
        width=info["width"],
        height=info["height"],
        duration_sec=info["duration"],
        fps=info["fps"],
    )
    return {"ok": True, "avatar": _enrich_avatar(created)}


@app.delete("/api/avatars/{avatar_id}")
def api_delete_avatar(avatar_id: str) -> Dict[str, Any]:
    deleted = delete_avatar(avatar_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Perfil de avatar não encontrado.")
    a_dir = AVATARS_DIR / avatar_id
    if a_dir.exists():
        shutil.rmtree(a_dir, ignore_errors=True)
    return {"ok": True}


# ==============================================================================
# ABA 2 — GERAR NARRAÇÃO (TEXTO -> MINHA VOZ)
# ==============================================================================
class NarrationRequest(BaseModel):
    voice_id: str
    text: str
    speed: float = 1.0
    title: Optional[str] = None


@app.post("/api/narrations/generate")
def api_generate_narration(req: NarrationRequest) -> Dict[str, Any]:
    voice = get_voice(req.voice_id)
    if not voice:
        raise HTTPException(status_code=404, detail="Escolha um perfil de voz salvo na Aba 1.")
    clean_text = req.text.strip()
    if not clean_text:
        raise HTTPException(status_code=400, detail="Digite ou cole o texto que deseja narrar.")

    speed = max(0.85, min(1.25, float(req.speed)))
    job = job_manager.create_job("audio", "Preparando divisão inteligente do roteiro...")

    def worker() -> None:
        try:
            words = clean_text.split()
            short_title = (req.title or "").strip() or " ".join(words[:6]) or "Narração Clonada"
            if len(short_title) > 54:
                short_title = short_title[:51] + "..."

            stem = f"voz_{_slugify(voice['name'], 'clone')}_{int(time.time())}"
            res = generate_cloned_narration(
                voice_row=voice,
                text=clean_text,
                speed=speed,
                output_stem=stem,
                on_progress=lambda p, st, dt: job_manager.update_job(job["id"], progress=p, stage=st, detail=dt),
                progress_range=(4, 96),
            )

            hist = add_history_item(
                item_id=f"aud_{uuid.uuid4().hex[:10]}",
                kind="audio",
                title=short_title,
                text_preview=clean_text,
                voice_name=voice["name"],
                mode_used=res["engine_used"],
                mp3_file=res["mp3_file"],
                wav_file=res["wav_file"],
                duration_sec=res["duration_sec"],
                meta={"speed": speed, "chunks": res["chunks_count"]},
            )
            job_manager.complete_job(job["id"], _enrich_history(hist), stage="Narração concluída com sucesso!")
        except Exception as exc:
            job_manager.fail_job(job["id"], str(exc))

    threading.Thread(target=worker, daemon=True).start()
    return {"ok": True, "job_id": job["id"]}


# ==============================================================================
# ABA 3 — GERAR VÍDEO DO CLONE (TEXTO OU ÁUDIO -> VÍDEO 1080P SINCRONIZADO)
# ==============================================================================
@app.post("/api/videos/generate")
async def api_generate_video(
    avatar_id: str = Form(...),
    source_type: str = Form("text"),  # "text" | "history_audio" | "upload_audio"
    voice_id: str = Form(""),
    text: str = Form(""),
    speed: float = Form(1.0),
    history_audio_id: str = Form(""),
    blur_enabled: bool = Form(True),
    blur_intensity: str = Form("medio"),
    audio_file: Optional[UploadFile] = File(None),
) -> Dict[str, Any]:
    avatar = get_avatar(avatar_id)
    if not avatar:
        raise HTTPException(status_code=404, detail="Escolha um vídeo base (Avatar) salvo na Aba 1.")

    speed = max(0.85, min(1.25, float(speed)))
    uploaded_temp_path: Optional[Path] = None

    if source_type == "text":
        voice = get_voice(voice_id)
        if not voice:
            raise HTTPException(status_code=404, detail="Escolha um perfil de voz salvo para narrar o texto.")
        if not text.strip():
            raise HTTPException(status_code=400, detail="Digite o texto que o seu clone deve narrar.")
    elif source_type == "history_audio":
        hist_item = get_history_item(history_audio_id)
        if not hist_item or not hist_item.get("wav_file"):
            raise HTTPException(status_code=404, detail="Escolha um áudio gerado válido na lista.")
    elif source_type == "upload_audio":
        if audio_file is None:
            raise HTTPException(status_code=400, detail="Envie um arquivo MP3 ou WAV.")
        raw_bytes = await audio_file.read()
        if len(raw_bytes) < 500:
            raise HTTPException(status_code=400, detail="O áudio enviado está vazio.")
        ext = Path(audio_file.filename or "audio.mp3").suffix.lower() or ".mp3"
        uploaded_temp_path = TEMP_DIR / f"up_aud_{uuid.uuid4().hex[:8]}{ext}"
        uploaded_temp_path.write_bytes(raw_bytes)
    else:
        raise HTTPException(status_code=400, detail="Tipo de entrada inválido.")

    job = job_manager.create_job("video", "1/3 Gerando voz...")

    def worker() -> None:
        audio_wav_path: Optional[Path] = None
        mp3_name = ""
        wav_name = ""
        voice_used_name = ""
        title_label = ""

        try:
            if source_type == "text":
                voice_row = get_voice(voice_id)
                assert voice_row is not None
                voice_used_name = voice_row["name"]
                clean_txt = text.strip()
                words = clean_txt.split()
                title_label = " ".join(words[:6]) or f"Vídeo {avatar['name']}"
                if len(title_label) > 54:
                    title_label = title_label[:51] + "..."

                job_manager.update_job(job["id"], progress=3, stage="1/3 Gerando voz...", detail=f"Clonando voz: {voice_used_name}")
                nar_stem = f"voz_vid_{int(time.time())}_{uuid.uuid4().hex[:5]}"
                nar_res = generate_cloned_narration(
                    voice_row=voice_row,
                    text=clean_txt,
                    speed=speed,
                    output_stem=nar_stem,
                    on_progress=lambda p, _st, dt: job_manager.update_job(
                        job["id"], progress=p, stage="1/3 Gerando voz...", detail=dt
                    ),
                    progress_range=(4, 33),
                )
                audio_wav_path = nar_res["wav_path"]
                mp3_name = nar_res["mp3_file"]
                wav_name = nar_res["wav_file"]

            elif source_type == "history_audio":
                hist_row = get_history_item(history_audio_id)
                assert hist_row is not None
                job_manager.update_job(job["id"], progress=18, stage="1/3 Gerando voz...", detail="Carregando narração salva...")
                audio_wav_path = OUTPUT_DIR / hist_row["wav_file"]
                mp3_name = hist_row.get("mp3_file", "")
                wav_name = hist_row.get("wav_file", "")
                voice_used_name = hist_row.get("voice_name") or "Áudio Salvo"
                title_label = hist_row.get("title") or f"Vídeo {avatar['name']}"

            else:
                assert uploaded_temp_path is not None
                job_manager.update_job(job["id"], progress=15, stage="1/3 Gerando voz...", detail="Preparando áudio enviado...")
                stem_u = f"audio_enviado_{int(time.time())}_{uuid.uuid4().hex[:5]}"
                out_w = OUTPUT_DIR / f"{stem_u}.wav"
                out_m = OUTPUT_DIR / f"{stem_u}.mp3"
                convert_uploaded_audio_to_wav_mp3(uploaded_temp_path, out_w, out_m)
                audio_wav_path = out_w
                mp3_name = out_m.name
                wav_name = out_w.name
                voice_used_name = "Áudio Enviado"
                title_label = f"Vídeo • {avatar['name']}"

            assert audio_wav_path is not None and audio_wav_path.exists()

            vid_stem = f"video_{_slugify(avatar['name'], 'clone')}_{int(time.time())}"
            vid_res = generate_cloned_video(
                avatar_row=avatar,
                audio_wav=audio_wav_path,
                blur_enabled=blur_enabled,
                blur_intensity=blur_intensity,
                output_stem=vid_stem,
                on_progress=lambda p, st, dt: job_manager.update_job(job["id"], progress=p, stage=st, detail=dt),
                start_pct=34,
            )

            hist_vid = add_history_item(
                item_id=f"vid_{uuid.uuid4().hex[:10]}",
                kind="video",
                title=title_label,
                text_preview=text.strip() if source_type == "text" else f" Fonte de áudio: {voice_used_name}",
                voice_name=voice_used_name,
                avatar_name=avatar["name"],
                mode_used=vid_res["engine_used"],
                mp3_file=mp3_name,
                wav_file=wav_name,
                mp4_file=vid_res["mp4_file"],
                thumb_file=vid_res["thumb_file"],
                duration_sec=vid_res["duration_sec"],
                meta={
                    "blur_enabled": blur_enabled,
                    "blur_intensity": blur_intensity,
                    "resolution": f"{vid_res['width']}x{vid_res['height']}",
                },
            )
            job_manager.complete_job(job["id"], _enrich_history(hist_vid), stage="Vídeo 1080p pronto para assistir e baixar!")
        except Exception as exc:
            job_manager.fail_job(job["id"], str(exc))
        finally:
            if uploaded_temp_path and uploaded_temp_path.exists():
                uploaded_temp_path.unlink(missing_ok=True)

    threading.Thread(target=worker, daemon=True).start()
    return {"ok": True, "job_id": job["id"]}


# ==============================================================================
# PROGRESSO EM TEMPO REAL (WEBSOCKET + POLLING) & HISTÓRICO
# ==============================================================================
@app.get("/api/jobs/{job_id}")
def api_get_job(job_id: str) -> Dict[str, Any]:
    job = job_manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Tarefa não encontrada.")
    return job


@app.websocket("/ws/progress")
async def ws_progress(websocket: WebSocket) -> None:
    await job_manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        job_manager.disconnect(websocket)
    except Exception:
        job_manager.disconnect(websocket)


@app.get("/api/history")
def api_list_history(kind: Optional[str] = None) -> Dict[str, Any]:
    rows = list_history(kind=kind)
    valid = []
    for r in rows:
        if r["kind"] == "video" and r.get("mp4_file") and not (OUTPUT_DIR / r["mp4_file"]).exists():
            continue
        if r["kind"] == "audio" and r.get("mp3_file") and not (OUTPUT_DIR / r["mp3_file"]).exists():
            continue
        valid.append(_enrich_history(r))
    return {"items": valid}


@app.delete("/api/history/{item_id}")
def api_delete_history(item_id: str) -> Dict[str, Any]:
    deleted = delete_history_item(item_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Item não encontrado no histórico.")
    for key in ("mp3_file", "wav_file", "mp4_file", "thumb_file"):
        fname = deleted.get(key)
        if fname:
            (OUTPUT_DIR / fname).unlink(missing_ok=True)
    return {"ok": True}


@app.get("/download/{filename}")
def download_output_file(filename: str):
    safe_name = Path(filename).name
    target = OUTPUT_DIR / safe_name
    if not target.exists():
        raise HTTPException(status_code=404, detail="Arquivo não encontrado em /output.")
    return FileResponse(
        path=str(target),
        filename=safe_name,
        media_type="application/octet-stream",
    )


# Montagem de mídia local e interface estática
app.mount("/output", StaticFiles(directory=str(OUTPUT_DIR)), name="output")
app.mount("/media", StaticFiles(directory=str(DATA_DIR)), name="media")
app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIR)), name="assets")


@app.get("/")
def serve_index():
    index_file = FRONTEND_DIR / "index.html"
    if not index_file.exists():
        return JSONResponse({"error": "Interface frontend não encontrada."}, status_code=500)
    return FileResponse(str(index_file))
