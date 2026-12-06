"""Run: RENDER_API_TOKEN=test-token-abcdefghijklmnopqrstuvwxyz pytest -q tests/"""
from __future__ import annotations

import base64
import os
import subprocess
import time
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
TOKEN = "test-token-abcdefghijklmnopqrstuvwxyz"
os.environ.setdefault("RENDER_API_TOKEN", TOKEN)
os.environ.setdefault("JOB_TIMEOUT_SECONDS", "300")


@pytest.fixture(scope="session")
def client(tmp_path_factory):
    os.environ["DATA_DIR"] = str(tmp_path_factory.mktemp("data"))
    from fastapi.testclient import TestClient
    from app.main import app
    return TestClient(app)


H = {"Authorization": f"Bearer {TOKEN}"}


def tone(path: Path, secs: float = 1.5) -> Path:
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i",
                    f"sine=frequency=440:duration={secs}", str(path)], check=True)
    return path


# ---------- schema / safety ----------
def test_storyboard_requires_time_source():
    from app.schema import Storyboard
    with pytest.raises(Exception):
        Storyboard(title="x", scenes=[{"id": "a"}])


def test_duplicate_scene_ids_rejected():
    from app.schema import Storyboard
    with pytest.raises(Exception):
        Storyboard(title="x", scenes=[{"id": "a", "duration": 2}, {"id": "a", "duration": 2}])


@pytest.mark.parametrize("ref", ["../etc/passwd", "/etc/passwd", "characters/../../x.png",
                                 "characters/$(rm -rf).png", "characters/a;b.png", ""])
def test_asset_path_traversal_blocked(ref):
    from app.schema import AssetError, IMAGE_EXT, resolve_asset
    with pytest.raises(AssetError):
        resolve_asset(ref, {"uploads": ROOT / "data", "*": ROOT / "assets"}, IMAGE_EXT)


def test_asset_wrong_extension_blocked():
    from app.schema import AssetError, AUDIO_EXT, resolve_asset
    with pytest.raises(AssetError):
        resolve_asset("characters/presenter.png", {"*": ROOT / "assets"}, AUDIO_EXT)


def test_known_asset_resolves():
    from app.schema import IMAGE_EXT, resolve_asset
    p = resolve_asset("characters/presenter.png", {"*": ROOT / "assets"}, IMAGE_EXT)
    assert p.is_file()


# ---------- text ----------
def test_subtitle_split_no_orphans():
    from app.text import split_subtitles
    chunks = split_subtitles("क्या आपकी दुकान या छोटा बिज़नेस है? तो उद्यम रजिस्ट्रेशन के बारे में ये बातें ज़रूर जानिए।")
    assert all(len(c.split()) >= 2 for c in chunks)
    assert " ".join(chunks).replace("  ", " ") == "क्या आपकी दुकान या छोटा बिज़नेस है? तो उद्यम रजिस्ट्रेशन के बारे में ये बातें ज़रूर जानिए।"


def test_subtitle_timing_covers_speech_exactly():
    from app.text import time_subtitles
    out = time_subtitles(["एक दो", "तीन चार पाँच"], 1.0, 4.0)
    assert out[0][0] == pytest.approx(1.0)
    assert out[-1][1] == pytest.approx(5.0)
    assert all(a < b for a, b, _ in out)


def test_mixed_script_runs():
    from app.text import runs
    r = runs("CK Online सेंटर")
    assert r[0] == ("CK Online ", False) and r[1] == ("सेंटर", True)


# ---------- API ----------
def test_health_open(client):
    assert client.get("/health").json()["ok"] is True


def test_auth_required(client):
    assert client.get("/assets").status_code == 401
    assert client.get("/assets", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert client.get("/assets", headers=H).status_code == 200


def test_upload_rejects_bad_base64(client):
    r = client.post("/uploads", headers=H, json={"filename": "a.wav", "format": "wav", "content_base64": "%%%"})
    assert r.status_code == 400


def test_upload_rejects_non_audio(client):
    r = client.post("/uploads", headers=H, json={"filename": "a.wav", "format": "wav",
                                                 "content_base64": base64.b64encode(b"not audio").decode()})
    assert r.status_code == 400


def test_pcm_upload_from_gemini_format(client):
    pcm = (b"\x00\x10" * 24000)  # 1 s of 24 kHz 16-bit mono
    r = client.post("/uploads", headers=H, json={"filename": "g.pcm", "format": "pcm_s16le_24000",
                                                 "content_base64": base64.b64encode(pcm).decode()})
    assert r.status_code == 200
    assert r.json()["duration_s"] == pytest.approx(1.0, abs=0.05)


def test_unknown_output_file_blocked(client):
    assert client.get("/jobs/abcdefabcdef/files/reel.mp4", headers=H).status_code == 404
    assert client.get("/jobs/../../etc/files/passwd", headers=H).status_code == 404


def test_full_render_720p_audio_sync(client, tmp_path):
    """Renders a 2-scene reel; checks duration == sum of scene durations and outputs exist."""
    wav = tone(tmp_path / "n.wav", 1.5)
    up = client.post("/uploads", headers=H, json={"filename": "n.wav", "format": "wav",
                                                  "content_base64": base64.b64encode(wav.read_bytes()).decode()}).json()
    sb = {
        "title": "टेस्ट reel", "preset": "720p", "fps": 24,
        "music": {"asset": "music/soft_pad.wav", "volume": 0.1},
        "scenes": [
            {"id": "a", "narration_audio": up["ref"], "tail_pad": 0.5, "background": "backgrounds/csc_office.png",
             "characters": [{"asset": "characters/presenter.png", "enter": "pop"}],
             "headline": "उद्यम रजिस्ट्रेशन", "bubble": {"text": "नमस्ते!"}, "icon": "icons/check.png",
             "subtitle": "यह एक छोटा सा टेस्ट है।"},
            {"id": "b", "duration": 1.5, "background": "#204060", "subtitle": "दूसरा दृश्य"},
        ],
    }
    r = client.post("/jobs", headers=H, json=sb)
    assert r.status_code == 202
    jid = r.json()["job_id"]
    for _ in range(240):
        st = client.get(f"/jobs/{jid}", headers=H).json()
        if st["status"] in ("done", "failed"):
            break
        time.sleep(0.5)
    assert st["status"] == "done", st.get("error")
    expected = 1.5 + 0.5 + 1.5
    assert st["result"]["duration_s"] == pytest.approx(expected, abs=0.05)
    video = client.get(f"/jobs/{jid}/files/reel.mp4", headers=H)
    assert video.status_code == 200 and len(video.content) > 10_000
    out = tmp_path / "r.mp4"
    out.write_bytes(video.content)
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,width,height",
                            "-of", "csv=p=0", str(out)], capture_output=True, text=True).stdout
    assert "h264,720,1280" in probe and "aac" in probe
    srt = client.get(f"/jobs/{jid}/files/subtitles.srt", headers=H).text
    assert "00:00:00,100" in srt  # first cue starts right after scene start
    assert client.get(f"/jobs/{jid}/files/thumbnail.jpg", headers=H).status_code == 200


def test_invalid_asset_fails_job_cleanly(client):
    sb = {"title": "x", "preset": "720p", "scenes": [{"id": "a", "duration": 1.5, "background": "backgrounds/nope.png"}]}
    jid = client.post("/jobs", headers=H, json=sb).json()["job_id"]
    for _ in range(60):
        st = client.get(f"/jobs/{jid}", headers=H).json()
        if st["status"] in ("done", "failed"):
            break
        time.sleep(0.25)
    assert st["status"] == "failed" and "not found" in st["error"]


# ---------- one narration for the whole reel (one TTS request) ----------
def _speech_with_pauses(tmp_path, lens=(1.2, 2.4, 1.6), pause=0.6) -> Path:
    """Tones stand in for spoken scenes, separated by silence like a TTS take."""
    parts = []
    for i, d in enumerate(lens):
        tone(tmp_path / f"p{i}.wav", d)
        parts.append(tmp_path / f"p{i}.wav")
    args = ["ffmpeg", "-y", "-v", "error"]
    flt = []
    for i, p in enumerate(parts):
        args += ["-i", str(p)]
        flt.append(f"[{i}:a]aresample=48000,apad=pad_dur={pause}[a{i}]")
    flt.append("".join(f"[a{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=0:a=1[o]")
    out = tmp_path / "whole.wav"
    subprocess.run(args + ["-filter_complex", ";".join(flt), "-map", "[o]", str(out)], check=True)
    return out


def test_split_narration_at_pauses(tmp_path):
    from app.audio import probe_duration, split_narration
    whole = _speech_with_pauses(tmp_path)
    segs = split_narration(whole, [12, 24, 16], tmp_path / "segs", timeout=60)
    durs = [probe_duration(s) for s in segs]
    assert len(segs) == 3
    for got, want in zip(durs, (1.2, 2.4, 1.6)):
        assert got == pytest.approx(want, abs=0.25)


def test_choose_cuts_falls_back_without_pauses():
    from app.audio import choose_cuts
    cuts = choose_cuts(10.0, [], [1, 1, 2])
    assert [a for a, b in cuts] == pytest.approx([2.5, 5.0])


def test_storyboard_level_narration_render(client, tmp_path):
    whole = _speech_with_pauses(tmp_path)
    up = client.post("/uploads", headers=H, json={"filename": "w.wav", "format": "wav",
                                                  "content_base64": base64.b64encode(whole.read_bytes()).decode()}).json()
    sb = {"title": "one take", "preset": "720p", "fps": 24, "narration_audio": up["ref"],
          "scenes": [{"id": "a", "subtitle": "पहला दृश्य छोटा", "tail_pad": 0.3},
                     {"id": "b", "subtitle": "दूसरा दृश्य थोड़ा लंबा वाला है", "tail_pad": 0.3},
                     {"id": "c", "subtitle": "तीसरा दृश्य मध्यम", "tail_pad": 0.3}]}
    jid = client.post("/jobs", headers=H, json=sb).json()["job_id"]
    for _ in range(240):
        st = client.get(f"/jobs/{jid}", headers=H).json()
        if st["status"] in ("done", "failed"):
            break
        time.sleep(0.5)
    assert st["status"] == "done", st.get("error")
    scenes = st["result"]["scenes"]
    assert [round(s["duration"], 1) for s in scenes] == pytest.approx([1.5, 2.7, 1.9], abs=0.15)


def test_mixing_narration_modes_rejected():
    from app.schema import Storyboard
    with pytest.raises(Exception):
        Storyboard(title="x", narration_audio="uploads/a.wav",
                   scenes=[{"id": "a", "narration_audio": "uploads/b.wav"}])


def test_ledger_roundtrip(client):
    h = {"Authorization": "Bearer " + os.environ["RENDER_API_TOKEN"]}
    assert client.post("/ledger", json={"kind": "script", "usd": 0.03, "topic": "PAN कार्ड"}).status_code == 401
    assert client.post("/ledger", json={"kind": "script", "usd": 0.03, "topic": "PAN कार्ड"}, headers=h).status_code == 200
    assert client.post("/ledger", json={"kind": "draft", "usd": 0, "topic": "PAN कार्ड"}, headers=h).status_code == 200
    assert client.post("/ledger", json={"kind": "BAD kind", "usd": 1}, headers=h).status_code == 422
    s = client.get("/ledger/summary", headers=h).json()
    assert s["usd_total"] >= 0.03 and s["counts"]["draft"] >= 1 and "PAN कार्ड" in s["recent_topics"]
    assert client.get("/ledger/summary?month=bad", headers=h).status_code == 400
    st = client.get("/stats", headers=h).json()
    assert st["disk_free_gb"] > 0 and "jobs_kept" in st
