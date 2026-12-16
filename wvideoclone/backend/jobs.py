"""Gerenciador de tarefas assíncronas com progresso em tempo real via WebSocket e Polling."""

from __future__ import annotations

import asyncio
import time
import uuid
from typing import Any, Dict, List, Optional, Set

from fastapi import WebSocket


class JobManager:
    def __init__(self) -> None:
        self.jobs: Dict[str, Dict[str, Any]] = {}
        self.clients: Set[WebSocket] = set()
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.clients.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self.clients.discard(ws)

    def create_job(self, kind: str, message: str = "Iniciando processamento...") -> Dict[str, Any]:
        job_id = uuid.uuid4().hex[:12]
        job = {
            "id": job_id,
            "kind": kind,
            "status": "running",  # running | completed | failed
            "progress": 2,
            "stage": message,
            "detail": "",
            "result": None,
            "error": None,
            "created_at": time.time(),
            "updated_at": time.time(),
        }
        self.jobs[job_id] = job
        self._notify_threadsafe(job)
        return job

    def update_job(
        self,
        job_id: str,
        progress: Optional[int] = None,
        stage: Optional[str] = None,
        detail: Optional[str] = None,
    ) -> None:
        job = self.jobs.get(job_id)
        if not job:
            return
        if progress is not None:
            job["progress"] = max(0, min(100, int(progress)))
        if stage is not None:
            job["stage"] = stage
        if detail is not None:
            job["detail"] = detail
        job["updated_at"] = time.time()
        self._notify_threadsafe(job)

    def complete_job(self, job_id: str, result: Dict[str, Any], stage: str = "Concluído com sucesso!") -> None:
        job = self.jobs.get(job_id)
        if not job:
            return
        job["status"] = "completed"
        job["progress"] = 100
        job["stage"] = stage
        job["detail"] = ""
        job["result"] = result
        job["updated_at"] = time.time()
        self._notify_threadsafe(job)

    def fail_job(self, job_id: str, error_msg: str) -> None:
        job = self.jobs.get(job_id)
        if not job:
            return
        job["status"] = "failed"
        job["stage"] = "Erro durante o processamento"
        job["error"] = error_msg
        job["updated_at"] = time.time()
        self._notify_threadsafe(job)

    def get_job(self, job_id: str) -> Optional[Dict[str, Any]]:
        return self.jobs.get(job_id)

    def _notify_threadsafe(self, job: Dict[str, Any]) -> None:
        if not self._loop or not self.clients:
            return
        payload = dict(job)
        try:
            asyncio.run_coroutine_threadsafe(self._broadcast(payload), self._loop)
        except Exception:
            pass

    async def _broadcast(self, payload: Dict[str, Any]) -> None:
        stale: List[WebSocket] = []
        for ws in list(self.clients):
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.clients.discard(ws)


job_manager = JobManager()
