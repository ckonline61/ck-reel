"""Single-worker job queue. One render at a time (2 vCPU VPS), others wait in line.

Job state is kept in memory and mirrored to <outputs>/<job_id>/job.json so status
survives a container restart (an in-flight job is marked failed after restart).
"""
from __future__ import annotations

import json
import queue
import shutil
import threading
import time
import traceback
import uuid
from dataclasses import asdict, dataclass, field
from pathlib import Path

from .config import Settings
from .render import RenderCancelled, Renderer, RenderTimeout
from .schema import AssetError, Storyboard


@dataclass
class Job:
    id: str
    title: str
    status: str = "queued"  # queued | running | done | failed | cancelled
    progress: float = 0.0
    message: str = ""
    created_at: float = field(default_factory=time.time)
    started_at: float | None = None
    finished_at: float | None = None
    result: dict | None = None
    error: str | None = None


class JobManager:
    def __init__(self, settings: Settings):
        self.s = settings
        self.renderer = Renderer(settings)
        self.jobs: dict[str, Job] = {}
        self.cancels: dict[str, threading.Event] = {}
        self.q: "queue.Queue[tuple[str, Storyboard]]" = queue.Queue()
        self.lock = threading.Lock()
        for d in (settings.uploads_dir, settings.outputs_dir, settings.work_dir):
            d.mkdir(parents=True, exist_ok=True)
        self._load_existing()
        threading.Thread(target=self._worker, daemon=True, name="render-worker").start()
        threading.Thread(target=self._janitor, daemon=True, name="janitor").start()

    # ---- api ----
    def submit(self, sb: Storyboard) -> Job:
        job = Job(id=uuid.uuid4().hex[:12], title=sb.title)
        with self.lock:
            self.jobs[job.id] = job
            self.cancels[job.id] = threading.Event()
        out = self.s.outputs_dir / job.id
        out.mkdir(parents=True, exist_ok=True)
        (out / "storyboard.json").write_text(sb.model_dump_json(indent=2), encoding="utf-8")
        self._persist(job)
        self.q.put((job.id, sb))
        return job

    def get(self, job_id: str) -> Job | None:
        return self.jobs.get(job_id)

    def cancel(self, job_id: str) -> bool:
        job = self.jobs.get(job_id)
        if not job or job.status not in ("queued", "running"):
            return False
        self.cancels[job_id].set()
        if job.status == "queued":
            self._finish(job, "cancelled", error="cancelled before start")
        return True

    def queue_length(self) -> int:
        return sum(1 for j in self.jobs.values() if j.status in ("queued", "running"))

    # ---- internals ----
    def _worker(self) -> None:
        while True:
            job_id, sb = self.q.get()
            job = self.jobs.get(job_id)
            if job is None or job.status != "queued":
                continue
            job.status, job.started_at = "running", time.time()
            self._persist(job)
            work = self.s.work_dir / job_id

            def progress(p: float, msg: str) -> None:
                job.progress, job.message = round(p, 3), msg

            try:
                meta = self.renderer.render(sb, self.s.outputs_dir / job_id, work,
                                            progress=progress, cancel=self.cancels[job_id])
                job.result = meta
                self._finish(job, "done")
            except RenderCancelled:
                self._finish(job, "cancelled", error="cancelled")
            except RenderTimeout:
                self._finish(job, "failed", error=f"timed out after {self.s.job_timeout_s}s")
            except AssetError as e:
                self._finish(job, "failed", error=str(e))
            except Exception as e:  # keep the worker alive whatever happens
                self._finish(job, "failed", error=f"{type(e).__name__}: {e}")
                traceback.print_exc()
            finally:
                shutil.rmtree(work, ignore_errors=True)

    def _finish(self, job: Job, status: str, error: str | None = None) -> None:
        job.status, job.error, job.finished_at = status, error, time.time()
        if status == "done":
            job.progress = 1.0
        self._persist(job)

    def _persist(self, job: Job) -> None:
        d = self.s.outputs_dir / job.id
        d.mkdir(parents=True, exist_ok=True)
        (d / "job.json").write_text(json.dumps(asdict(job), ensure_ascii=False, indent=2), encoding="utf-8")

    def _load_existing(self) -> None:
        for f in self.s.outputs_dir.glob("*/job.json"):
            try:
                job = Job(**json.loads(f.read_text(encoding="utf-8")))
            except Exception:
                continue
            if job.status in ("queued", "running"):
                job.status, job.error = "failed", "interrupted by restart"
                self._persist(job)
            self.jobs[job.id] = job
            self.cancels[job.id] = threading.Event()

    def _janitor(self) -> None:
        """Delete finished outputs and uploads older than RETENTION_DAYS, hourly."""
        while True:
            cutoff = time.time() - self.s.retention_days * 86400
            for d in self.s.outputs_dir.iterdir():
                job = self.jobs.get(d.name)
                if job and job.status in ("queued", "running"):
                    continue
                if d.is_dir() and d.stat().st_mtime < cutoff:
                    shutil.rmtree(d, ignore_errors=True)
                    self.jobs.pop(d.name, None)
            for f in self.s.uploads_dir.iterdir():
                if f.is_file() and f.stat().st_mtime < cutoff:
                    f.unlink(missing_ok=True)
            time.sleep(3600)
