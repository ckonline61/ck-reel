# CK Online AI Comic Reel Automation

Hindi motion-comic reels for **CK Online Center, Mainpur (Chhattisgarh)**, made automatically by n8n.

```
n8n (ckreel.ckonline.cloud)
  topic → research (official sources) → Hindi script (Claude) → voice (Gemini TTS)
        → renderer (this repo, private Docker network) → owner approval → Instagram / Facebook
```

## What is in here

| Path | What |
|---|---|
| `renderer/` | FastAPI + Pillow + FFmpeg service: storyboard JSON → 1080×1920 MP4, thumbnail, SRT |
| `renderer/assets/` | Character library, backgrounds, icons, background music, logo |
| `renderer/samples/udyam_demo.json` | Example storyboard with its official source |
| `renderer/tests/` | `pytest` suite (auth, path safety, audio sync, subtitles, full render) |
| `docs/content_rules.md` | Content rules every script must follow (no money talk, verified facts only) |

## Renderer API (all routes except `/health` need `Authorization: Bearer <RENDER_API_TOKEN>`)

| Method | Route | Use |
|---|---|---|
| GET | `/health` | ffmpeg, fonts and Hindi shaping check |
| POST | `/uploads` | base64 audio/image (`wav`, `mp3`, `pcm_s16le_24000` from Gemini) → `{"ref": "uploads/…"}` |
| POST | `/jobs` | storyboard JSON → `{"job_id"}` (one render at a time) |
| GET | `/jobs/{id}` | status, progress, result |
| POST | `/jobs/{id}/cancel` | stop a job |
| GET | `/jobs/{id}/files/{reel.mp4, thumbnail.jpg, subtitles.srt, meta.json}` | outputs |
| GET | `/assets` | list of characters, backgrounds, icons, music |

## Deploy (Hostinger Docker Manager)

1. Docker Manager → Compose → **Compose manually**, name `ck-renderer`.
2. Paste `renderer/docker-compose.yml`.
3. In **Environment** add `RENDER_API_TOKEN=<long random value>` (keep it secret; the same value goes into the n8n credential).
4. Deploy. The service has **no public port**; n8n reaches it at `http://ck-renderer:8000`.

It joins the `ck-flow_default` network of the n8n app, is limited to 1.5 CPU / 3 GB RAM, renders one job
at a time, times out after 15 minutes and deletes outputs older than 30 days.

## Local test

```bash
cd renderer
pip install -r requirements.txt pytest httpx
RENDER_API_TOKEN=test-token-abcdefghijklmnopqrstuvwxyz pytest -q tests/
```

## Replacing the placeholder characters

The characters in `renderer/assets/characters/` are simple original placeholders.
Drop final illustrated PNGs (transparent background, standing pose, ~1000 px tall) into the
`renderer_assets` volume with the **same file names** — no code change needed.
