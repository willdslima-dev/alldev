"""Banco SQLite local para perfis de voz, perfis de avatar e histórico de gerações."""

from __future__ import annotations

import json
import sqlite3
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from .config import DB_PATH


def _conn() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    return conn


def init_db() -> None:
    with _conn() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS voice_profiles (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                sample_wav TEXT NOT NULL,
                original_file TEXT NOT NULL,
                duration_sec REAL DEFAULT 0,
                elevenlabs_voice_id TEXT DEFAULT '',
                fishaudio_model_id TEXT DEFAULT '',
                created_at REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS avatar_profiles (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                video_file TEXT NOT NULL,
                thumb_file TEXT NOT NULL,
                width INTEGER DEFAULT 1920,
                height INTEGER DEFAULT 1080,
                duration_sec REAL DEFAULT 0,
                fps REAL DEFAULT 30,
                created_at REAL NOT NULL
            );

            CREATE TABLE IF NOT EXISTS history_items (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL, -- 'audio' ou 'video'
                title TEXT NOT NULL,
                text_preview TEXT DEFAULT '',
                voice_name TEXT DEFAULT '',
                avatar_name TEXT DEFAULT '',
                mode_used TEXT DEFAULT '',
                mp3_file TEXT DEFAULT '',
                wav_file TEXT DEFAULT '',
                mp4_file TEXT DEFAULT '',
                thumb_file TEXT DEFAULT '',
                duration_sec REAL DEFAULT 0,
                meta_json TEXT DEFAULT '{}',
                created_at REAL NOT NULL
            );
            """
        )


def list_voices() -> List[Dict[str, Any]]:
    with _conn() as conn:
        rows = conn.execute("SELECT * FROM voice_profiles ORDER BY created_at DESC").fetchall()
        return [dict(r) for r in rows]


def get_voice(voice_id: str) -> Optional[Dict[str, Any]]:
    with _conn() as conn:
        row = conn.execute("SELECT * FROM voice_profiles WHERE id = ?", (voice_id,)).fetchone()
        return dict(row) if row else None


def add_voice(
    voice_id: str,
    name: str,
    sample_wav: str,
    original_file: str,
    duration_sec: float,
) -> Dict[str, Any]:
    now = time.time()
    with _conn() as conn:
        conn.execute(
            """
            INSERT INTO voice_profiles (id, name, sample_wav, original_file, duration_sec, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (voice_id, name, sample_wav, original_file, duration_sec, now),
        )
    return get_voice(voice_id) or {}


def update_voice_remote_ids(
    voice_id: str,
    elevenlabs_voice_id: Optional[str] = None,
    fishaudio_model_id: Optional[str] = None,
) -> None:
    with _conn() as conn:
        if elevenlabs_voice_id is not None:
            conn.execute(
                "UPDATE voice_profiles SET elevenlabs_voice_id = ? WHERE id = ?",
                (elevenlabs_voice_id, voice_id),
            )
        if fishaudio_model_id is not None:
            conn.execute(
                "UPDATE voice_profiles SET fishaudio_model_id = ? WHERE id = ?",
                (fishaudio_model_id, voice_id),
            )


def delete_voice(voice_id: str) -> Optional[Dict[str, Any]]:
    item = get_voice(voice_id)
    if not item:
        return None
    with _conn() as conn:
        conn.execute("DELETE FROM voice_profiles WHERE id = ?", (voice_id,))
    return item


def list_avatars() -> List[Dict[str, Any]]:
    with _conn() as conn:
        rows = conn.execute("SELECT * FROM avatar_profiles ORDER BY created_at DESC").fetchall()
        return [dict(r) for r in rows]


def get_avatar(avatar_id: str) -> Optional[Dict[str, Any]]:
    with _conn() as conn:
        row = conn.execute("SELECT * FROM avatar_profiles WHERE id = ?", (avatar_id,)).fetchone()
        return dict(row) if row else None


def add_avatar(
    avatar_id: str,
    name: str,
    video_file: str,
    thumb_file: str,
    width: int,
    height: int,
    duration_sec: float,
    fps: float,
) -> Dict[str, Any]:
    now = time.time()
    with _conn() as conn:
        conn.execute(
            """
            INSERT INTO avatar_profiles (id, name, video_file, thumb_file, width, height, duration_sec, fps, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (avatar_id, name, video_file, thumb_file, width, height, duration_sec, fps, now),
        )
    return get_avatar(avatar_id) or {}


def delete_avatar(avatar_id: str) -> Optional[Dict[str, Any]]:
    item = get_avatar(avatar_id)
    if not item:
        return None
    with _conn() as conn:
        conn.execute("DELETE FROM avatar_profiles WHERE id = ?", (avatar_id,))
    return item


def list_history(kind: Optional[str] = None) -> List[Dict[str, Any]]:
    with _conn() as conn:
        if kind:
            rows = conn.execute(
                "SELECT * FROM history_items WHERE kind = ? ORDER BY created_at DESC", (kind,)
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM history_items ORDER BY created_at DESC").fetchall()
        result = []
        for r in rows:
            d = dict(r)
            try:
                d["meta"] = json.loads(d.get("meta_json") or "{}")
            except Exception:
                d["meta"] = {}
            result.append(d)
        return result


def get_history_item(item_id: str) -> Optional[Dict[str, Any]]:
    with _conn() as conn:
        row = conn.execute("SELECT * FROM history_items WHERE id = ?", (item_id,)).fetchone()
        if not row:
            return None
        d = dict(row)
        try:
            d["meta"] = json.loads(d.get("meta_json") or "{}")
        except Exception:
            d["meta"] = {}
        return d


def add_history_item(
    item_id: str,
    kind: str,
    title: str,
    text_preview: str = "",
    voice_name: str = "",
    avatar_name: str = "",
    mode_used: str = "",
    mp3_file: str = "",
    wav_file: str = "",
    mp4_file: str = "",
    thumb_file: str = "",
    duration_sec: float = 0.0,
    meta: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    now = time.time()
    with _conn() as conn:
        conn.execute(
            """
            INSERT INTO history_items (
                id, kind, title, text_preview, voice_name, avatar_name, mode_used,
                mp3_file, wav_file, mp4_file, thumb_file, duration_sec, meta_json, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                item_id,
                kind,
                title,
                text_preview[:280],
                voice_name,
                avatar_name,
                mode_used,
                mp3_file,
                wav_file,
                mp4_file,
                thumb_file,
                round(duration_sec, 2),
                json.dumps(meta or {}, ensure_ascii=False),
                now,
            ),
        )
    return get_history_item(item_id) or {}


def delete_history_item(item_id: str) -> Optional[Dict[str, Any]]:
    item = get_history_item(item_id)
    if not item:
        return None
    with _conn() as conn:
        conn.execute("DELETE FROM history_items WHERE id = ?", (item_id,))
    return item
