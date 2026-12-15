"""Persistência local em SQLite (WAL) para projetos e clipes do ClipesWill — zero Postgres necessário."""

from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from .config import DB_PATH

_DB_LOCK = threading.RLock()


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False, timeout=30.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def init_db() -> None:
    with _DB_LOCK:
        with _connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS tasks (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    source_type TEXT NOT NULL,
                    source_url TEXT,
                    source_path TEXT,
                    thumbnail_url TEXT,
                    source_duration REAL DEFAULT 0,
                    status TEXT NOT NULL DEFAULT 'queued',
                    stage TEXT NOT NULL DEFAULT 'queued',
                    progress REAL NOT NULL DEFAULT 0,
                    message TEXT DEFAULT '',
                    caption_template TEXT NOT NULL DEFAULT 'hormozi',
                    crop_mode TEXT NOT NULL DEFAULT 'face_track',
                    clip_length TEXT NOT NULL DEFAULT 'auto',
                    resolution TEXT NOT NULL DEFAULT '720p',
                    max_clips INTEGER NOT NULL DEFAULT 6,
                    range_start REAL,
                    range_end REAL,
                    instructions TEXT DEFAULT '',
                    summary TEXT DEFAULT '',
                    key_topics_json TEXT DEFAULT '[]',
                    engine_used TEXT DEFAULT '',
                    error_message TEXT DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS clips (
                    id TEXT PRIMARY KEY,
                    task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
                    clip_index INTEGER NOT NULL DEFAULT 0,
                    title TEXT NOT NULL,
                    start_sec REAL NOT NULL,
                    end_sec REAL NOT NULL,
                    duration REAL NOT NULL,
                    text TEXT DEFAULT '',
                    reasoning TEXT DEFAULT '',
                    virality_json TEXT DEFAULT '{}',
                    words_json TEXT DEFAULT '[]',
                    style_json TEXT DEFAULT '{}',
                    file_rel TEXT NOT NULL,
                    thumb_rel TEXT DEFAULT '',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE INDEX IF NOT EXISTS idx_clips_task_id ON clips(task_id, clip_index);
                """
            )


def _format_task_row(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    try:
        d["key_topics"] = json.loads(d.pop("key_topics_json", "[]") or "[]")
    except Exception:
        d["key_topics"] = []
    return d


def _format_clip_row(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    for field, target, fallback in (
        ("virality_json", "virality", {}),
        ("words_json", "words", []),
        ("style_json", "style", {}),
    ):
        raw = d.pop(field, None)
        try:
            d[target] = json.loads(raw) if raw else fallback
        except Exception:
            d[target] = fallback
    d["video_url"] = f"/media/clips/{d['file_rel']}?t={d['updated_at']}"
    d["thumbnail_url"] = f"/media/clips/{d['thumb_rel']}?t={d['updated_at']}" if d.get("thumb_rel") else ""
    return d


def create_task(record: Dict[str, Any]) -> Dict[str, Any]:
    now = _utc_now()
    payload = {
        "id": record["id"],
        "title": record.get("title") or "Processando vídeo...",
        "source_type": record.get("source_type") or "url",
        "source_url": record.get("source_url") or "",
        "source_path": record.get("source_path") or "",
        "thumbnail_url": record.get("thumbnail_url") or "",
        "source_duration": float(record.get("source_duration") or 0.0),
        "status": record.get("status") or "queued",
        "stage": record.get("stage") or "queued",
        "progress": float(record.get("progress") or 0.0),
        "message": record.get("message") or "Na fila de processamento...",
        "caption_template": record.get("caption_template") or "hormozi",
        "crop_mode": record.get("crop_mode") or "face_track",
        "clip_length": record.get("clip_length") or "auto",
        "resolution": record.get("resolution") or "720p",
        "max_clips": int(record.get("max_clips") or 6),
        "range_start": record.get("range_start"),
        "range_end": record.get("range_end"),
        "instructions": record.get("instructions") or "",
        "created_at": now,
        "updated_at": now,
    }
    with _DB_LOCK:
        with _connect() as conn:
            conn.execute(
                """
                INSERT INTO tasks (
                    id, title, source_type, source_url, source_path, thumbnail_url,
                    source_duration, status, stage, progress, message,
                    caption_template, crop_mode, clip_length, resolution, max_clips,
                    range_start, range_end, instructions, created_at, updated_at
                ) VALUES (
                    :id, :title, :source_type, :source_url, :source_path, :thumbnail_url,
                    :source_duration, :status, :stage, :progress, :message,
                    :caption_template, :crop_mode, :clip_length, :resolution, :max_clips,
                    :range_start, :range_end, :instructions, :created_at, :updated_at
                )
                """,
                payload,
            )
    return get_task(record["id"])  # type: ignore[return-value]


def update_task(task_id: str, **fields: Any) -> Optional[Dict[str, Any]]:
    if not fields:
        return get_task(task_id)
    if "key_topics" in fields:
        fields["key_topics_json"] = json.dumps(fields.pop("key_topics"), ensure_ascii=False)
    fields["updated_at"] = _utc_now()
    assignments = ", ".join(f"{k} = :{k}" for k in fields.keys())
    fields["id"] = task_id
    with _DB_LOCK:
        with _connect() as conn:
            conn.execute(f"UPDATE tasks SET {assignments} WHERE id = :id", fields)
    return get_task(task_id)


def list_tasks() -> List[Dict[str, Any]]:
    with _DB_LOCK:
        with _connect() as conn:
            rows = conn.execute("SELECT * FROM tasks ORDER BY created_at DESC").fetchall()
            tasks = [_format_task_row(r) for r in rows]
            for t in tasks:
                clip_rows = conn.execute(
                    "SELECT id, title, duration, virality_json, thumb_rel, updated_at FROM clips WHERE task_id = ? ORDER BY clip_index ASC",
                    (t["id"],),
                ).fetchall()
                t["clip_count"] = len(clip_rows)
                scores = []
                for cr in clip_rows:
                    try:
                        v = json.loads(cr["virality_json"] or "{}")
                        scores.append(int(v.get("total_score") or 0))
                    except Exception:
                        pass
                t["top_score"] = max(scores) if scores else 0
                if not t.get("thumbnail_url") and clip_rows and clip_rows[0]["thumb_rel"]:
                    t["thumbnail_url"] = f"/media/clips/{clip_rows[0]['thumb_rel']}?t={clip_rows[0]['updated_at']}"
            return tasks


def get_task(task_id: str) -> Optional[Dict[str, Any]]:
    with _DB_LOCK:
        with _connect() as conn:
            row = conn.execute("SELECT * FROM tasks WHERE id = ?", (task_id,)).fetchone()
            if not row:
                return None
            task = _format_task_row(row)
            clip_rows = conn.execute(
                "SELECT * FROM clips WHERE task_id = ? ORDER BY clip_index ASC",
                (task_id,),
            ).fetchall()
            task["clips"] = [_format_clip_row(cr) for cr in clip_rows]
            return task


def delete_task_row(task_id: str) -> Optional[Dict[str, Any]]:
    existing = get_task(task_id)
    if not existing:
        return None
    with _DB_LOCK:
        with _connect() as conn:
            conn.execute("DELETE FROM tasks WHERE id = ?", (task_id,))
    return existing


def insert_clip(record: Dict[str, Any]) -> Dict[str, Any]:
    now = _utc_now()
    payload = {
        "id": record["id"],
        "task_id": record["task_id"],
        "clip_index": int(record.get("clip_index", 0)),
        "title": record.get("title") or "Corte Viral",
        "start_sec": float(record["start_sec"]),
        "end_sec": float(record["end_sec"]),
        "duration": float(record["duration"]),
        "text": record.get("text") or "",
        "reasoning": record.get("reasoning") or "",
        "virality_json": json.dumps(record.get("virality") or {}, ensure_ascii=False),
        "words_json": json.dumps(record.get("words") or [], ensure_ascii=False),
        "style_json": json.dumps(record.get("style") or {}, ensure_ascii=False),
        "file_rel": record["file_rel"],
        "thumb_rel": record.get("thumb_rel") or "",
        "created_at": now,
        "updated_at": now,
    }
    with _DB_LOCK:
        with _connect() as conn:
            conn.execute(
                """
                INSERT INTO clips (
                    id, task_id, clip_index, title, start_sec, end_sec, duration,
                    text, reasoning, virality_json, words_json, style_json,
                    file_rel, thumb_rel, created_at, updated_at
                ) VALUES (
                    :id, :task_id, :clip_index, :title, :start_sec, :end_sec, :duration,
                    :text, :reasoning, :virality_json, :words_json, :style_json,
                    :file_rel, :thumb_rel, :created_at, :updated_at
                )
                """,
                payload,
            )
    return get_clip(record["id"])  # type: ignore[return-value]


def update_clip(clip_id: str, **fields: Any) -> Optional[Dict[str, Any]]:
    for dict_key, col_key in (("virality", "virality_json"), ("words", "words_json"), ("style", "style_json")):
        if dict_key in fields:
            fields[col_key] = json.dumps(fields.pop(dict_key), ensure_ascii=False)
    fields["updated_at"] = _utc_now()
    assignments = ", ".join(f"{k} = :{k}" for k in fields.keys())
    fields["id"] = clip_id
    with _DB_LOCK:
        with _connect() as conn:
            conn.execute(f"UPDATE clips SET {assignments} WHERE id = :id", fields)
    return get_clip(clip_id)


def get_clip(clip_id: str) -> Optional[Dict[str, Any]]:
    with _DB_LOCK:
        with _connect() as conn:
            row = conn.execute("SELECT * FROM clips WHERE id = ?", (clip_id,)).fetchone()
            return _format_clip_row(row) if row else None


def delete_clip_row(clip_id: str) -> Optional[Dict[str, Any]]:
    existing = get_clip(clip_id)
    if not existing:
        return None
    with _DB_LOCK:
        with _connect() as conn:
            conn.execute("DELETE FROM clips WHERE id = ?", (clip_id,))
    return existing
