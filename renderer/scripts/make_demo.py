"""End-to-end demo against a running renderer, exactly the way n8n will call it:
  1. make narration for each scene (mock TTS = espeak-ng, free and offline)
  2. POST /uploads   (base64 audio)       -> asset ref
  3. POST /jobs      (storyboard JSON)    -> job id
  4. GET  /jobs/{id} until done, then download reel.mp4 / thumbnail.jpg / subtitles.srt

Usage:
  RENDER_API_TOKEN=... python3 scripts/make_demo.py samples/udyam_demo.json out/ [--base http://localhost:8000]
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request
from pathlib import Path


def call(base: str, token: str, method: str, path: str, body: dict | None = None) -> bytes:
    data = json.dumps(body, ensure_ascii=False).encode() if body is not None else None
    req = urllib.request.Request(base + path, data=data, method=method, headers={
        "Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def mock_tts(text: str, out: Path) -> None:
    subprocess.run(["espeak-ng", "-v", "hi", "-s", "150", "-p", "45", "-w", str(out), text], check=True)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("sample")
    ap.add_argument("out")
    ap.add_argument("--base", default="http://localhost:8000")
    a = ap.parse_args()
    token = os.environ["RENDER_API_TOKEN"]
    doc = json.loads(Path(a.sample).read_text(encoding="utf-8"))
    sb = doc["storyboard"]
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory() as tmp:
        for sc in sb["scenes"]:
            wav = Path(tmp) / f"{sc['id']}.wav"
            mock_tts(sc.get("tts_text") or sc["subtitle"], wav)
            res = json.loads(call(a.base, token, "POST", "/uploads", {
                "filename": wav.name, "format": "wav",
                "content_base64": base64.b64encode(wav.read_bytes()).decode()}))
            sc["narration_audio"] = res["ref"]
            print(f"uploaded {sc['id']}: {res['duration_s']}s")

    job = json.loads(call(a.base, token, "POST", "/jobs", sb))
    jid = job["job_id"]
    print("job", jid)
    t0 = time.time()
    while True:
        st = json.loads(call(a.base, token, "GET", f"/jobs/{jid}"))
        print(f"  {st['status']:9} {st['progress']*100:5.1f}%  {st['message']}")
        if st["status"] in ("done", "failed", "cancelled"):
            break
        time.sleep(3)
    if st["status"] != "done":
        print("FAILED:", st.get("error"))
        return 1
    for name in ("reel.mp4", "thumbnail.jpg", "subtitles.srt", "meta.json"):
        (out / name).write_bytes(call(a.base, token, "GET", f"/jobs/{jid}/files/{name}"))
    print(f"done in {time.time() - t0:.1f}s ->", out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
