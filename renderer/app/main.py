"""HTTP API for n8n. Every route except /health needs `Authorization: Bearer <token>`.

POST /uploads          {"filename": "s1.wav", "format": "wav|mp3|pcm_s16le_24000", "content_base64": "..."}
                       -> {"ref": "uploads/<id>.wav", "duration_s": 3.2}
POST /jobs             storyboard JSON -> {"job_id": ..., "status": "queued"}
GET  /jobs/{id}        status + progress + result
POST /jobs/{id}/cancel
GET  /jobs/{id}/files/{name}   reel.mp4 | thumbnail.jpg | subtitles.srt | meta.json
GET  /assets           list of library assets (characters, backgrounds, icons, music)
POST /ledger           {"kind": "script|topics|tts|draft|published|rejected", "usd": 0.02, ...} -> append
GET  /ledger/summary   ?month=YYYY-MM  spend + counts for the month, recent topics (for de-duplication)
GET  /stats            disk usage of the data volume, job counts
"""
from __future__ import annotations

import base64
import json
import threading
from datetime import datetime, timedelta, timezone
import binascii
import hmac
import re
import shutil
import uuid
from dataclasses import asdict

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from . import audio as aud
from .config import load_settings
from .jobs import JobManager
from .schema import Storyboard

settings = load_settings()
if len(settings.api_token) < 24:
    raise RuntimeError("RENDER_API_TOKEN must be set (24+ characters)")

app = FastAPI(title="CK Online Reel Renderer", version="1.0.0", docs_url=None, redoc_url=None)
manager = JobManager(settings)

OUTPUT_FILES = {"reel.mp4", "thumbnail.jpg", "subtitles.srt", "meta.json"}
JOB_ID = re.compile(r"^[a-f0-9]{12}$")


def auth(authorization: str = Header(default="")) -> None:
    token = authorization.removeprefix("Bearer ").strip()
    if not hmac.compare_digest(token.encode(), settings.api_token.encode()):
        raise HTTPException(status_code=401, detail="unauthorized")


@app.get("/health")
def health() -> dict:
    from PIL import features
    checks = {
        "ffmpeg": shutil.which("ffmpeg") is not None,
        "devanagari_font": settings.font_bold.exists(),
        "latin_font": settings.font_bold.with_name(settings.font_bold.name.replace("Devanagari", "")).exists(),
        "hindi_shaping_raqm": bool(features.check("raqm")),
    }
    return {"ok": all(checks.values()), "checks": checks, "queue": manager.queue_length()}


class Upload(BaseModel):
    filename: str = Field(..., max_length=100)
    format: str = Field("wav", pattern=r"^(wav|mp3|ogg|m4a|png|jpg|pcm_s16le_24000)$")
    content_base64: str


@app.post("/uploads", dependencies=[Depends(auth)])
def upload(body: Upload) -> dict:
    try:
        raw = base64.b64decode(body.content_base64, validate=True)
    except (binascii.Error, ValueError):
        raise HTTPException(400, "content_base64 is not valid base64")
    if len(raw) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"file larger than {settings.max_upload_mb} MB")
    ext = "wav" if body.format == "pcm_s16le_24000" else body.format
    name = f"{uuid.uuid4().hex[:16]}.{ext}"
    path = settings.uploads_dir / name
    if body.format == "pcm_s16le_24000":
        aud.pcm_to_wav(raw, path)
    else:
        path.write_bytes(raw)
    result = {"ref": f"uploads/{name}", "bytes": path.stat().st_size}
    if ext in ("wav", "mp3", "ogg", "m4a"):
        try:
            result["duration_s"] = round(aud.probe_duration(path), 3)
        except Exception:
            path.unlink(missing_ok=True)
            raise HTTPException(400, "audio could not be read")
    return result


@app.post("/jobs", dependencies=[Depends(auth)], status_code=202)
def create_job(sb: Storyboard) -> dict:
    job = manager.submit(sb)
    return {"job_id": job.id, "status": job.status}


def _job(job_id: str):
    if not JOB_ID.match(job_id):
        raise HTTPException(404, "job not found")
    job = manager.get(job_id)
    if job is None:
        raise HTTPException(404, "job not found")
    return job


@app.get("/jobs/{job_id}", dependencies=[Depends(auth)])
def job_status(job_id: str) -> dict:
    return asdict(_job(job_id))


@app.post("/jobs/{job_id}/cancel", dependencies=[Depends(auth)])
def cancel_job(job_id: str) -> dict:
    _job(job_id)
    return {"cancelled": manager.cancel(job_id)}


@app.get("/jobs/{job_id}/files/{name}", dependencies=[Depends(auth)])
def job_file(job_id: str, name: str):
    job = _job(job_id)
    if name not in OUTPUT_FILES:
        raise HTTPException(404, "file not found")
    path = settings.outputs_dir / job.id / name
    if not path.is_file():
        raise HTTPException(404, "file not ready")
    return FileResponse(path)


@app.get("/assets", dependencies=[Depends(auth)])
def list_assets() -> dict:
    out = {}
    for kind in ("characters", "backgrounds", "icons", "music", "brand"):
        d = settings.assets_dir / kind
        out[kind] = sorted(f"{kind}/{p.name}" for p in d.glob("*") if p.is_file()) if d.exists() else []
    return out


# ---------------------------------------------------------------- ledger (spend + history)
IST = timezone(timedelta(hours=5, minutes=30))
_ledger_lock = threading.Lock()


class LedgerEntry(BaseModel):
    kind: str = Field(..., pattern=r"^[a-z_]{2,20}$")
    usd: float = Field(0.0, ge=0, le=100)
    topic: str | None = Field(None, max_length=300)
    title: str | None = Field(None, max_length=300)
    job_id: str | None = Field(None, max_length=40)
    note: str | None = Field(None, max_length=2000)
    extra: dict | None = None


def _ledger_path():
    return settings.data_dir / "ledger.jsonl"


@app.post("/ledger", dependencies=[Depends(auth)])
def ledger_add(entry: LedgerEntry) -> dict:
    rec = entry.model_dump(exclude_none=True)
    rec["ts"] = datetime.now(IST).isoformat(timespec="seconds")
    line = json.dumps(rec, ensure_ascii=False)
    if len(line) > 20000:
        raise HTTPException(413, "entry too large")
    with _ledger_lock, _ledger_path().open("a", encoding="utf-8") as f:
        f.write(line + "\n")
    return {"ok": True, "ts": rec["ts"]}


def _read_ledger() -> list[dict]:
    p = _ledger_path()
    if not p.exists():
        return []
    out = []
    for line in p.read_text(encoding="utf-8").splitlines():
        try:
            out.append(json.loads(line))
        except ValueError:
            continue
    return out


@app.get("/ledger/summary", dependencies=[Depends(auth)])
def ledger_summary(month: str | None = None) -> dict:
    if month is not None and not re.fullmatch(r"\d{4}-\d{2}", month):
        raise HTTPException(400, "month must be YYYY-MM")
    now = datetime.now(IST)
    month = month or now.strftime("%Y-%m")
    today = now.strftime("%Y-%m-%d")
    rows = _read_ledger()
    in_month = [r for r in rows if str(r.get("ts", "")).startswith(month)]
    counts: dict[str, int] = {}
    usd_by_kind: dict[str, float] = {}
    for r in in_month:
        k = r.get("kind", "?")
        counts[k] = counts.get(k, 0) + 1
        usd_by_kind[k] = round(usd_by_kind.get(k, 0.0) + float(r.get("usd", 0)), 5)
    topics, seen = [], set()
    for r in reversed(rows):
        t = (r.get("topic") or r.get("title") or "").strip()
        if r.get("kind") in ("draft", "published", "topic_pick") and t and t not in seen:
            seen.add(t)
            topics.append(t)
        if len(topics) >= 60:
            break
    return {
        "month": month,
        "usd_total": round(sum(float(r.get("usd", 0)) for r in in_month), 5),
        "usd_today": round(sum(float(r.get("usd", 0)) for r in rows if str(r.get("ts", "")).startswith(today)), 5),
        "usd_by_kind": usd_by_kind,
        "counts": counts,
        "recent_topics": topics,
        "last": rows[-10:],
    }


@app.get("/stats", dependencies=[Depends(auth)])
def stats() -> dict:
    du = shutil.disk_usage(settings.data_dir)

    def size(p):
        return sum(f.stat().st_size for f in p.rglob("*") if f.is_file()) if p.exists() else 0

    jobs = [d for d in settings.outputs_dir.iterdir() if d.is_dir()] if settings.outputs_dir.exists() else []
    return {
        "disk_total_gb": round(du.total / 1e9, 2), "disk_free_gb": round(du.free / 1e9, 2),
        "disk_used_pct": round(100 * (du.total - du.free) / du.total, 1),
        "outputs_mb": round(size(settings.outputs_dir) / 1e6, 1), "uploads_mb": round(size(settings.uploads_dir) / 1e6, 1),
        "jobs_kept": len(jobs), "queue": manager.queue_length(), "retention_days": settings.retention_days,
    }
