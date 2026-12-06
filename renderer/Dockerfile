FROM python:3.13-slim-bookworm

# ffmpeg for encoding, Noto fonts (Devanagari + Latin) for text, fribidi for Pillow's raqm shaping
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fonts-noto-core libfribidi0 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app
COPY assets ./assets

RUN useradd --uid 10001 --create-home renderer \
 && mkdir -p /data && chown -R renderer:renderer /data /app/assets
USER renderer

ENV DATA_DIR=/data \
    ASSETS_DIR=/app/assets \
    PYTHONUNBUFFERED=1

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health',timeout=4).status==200 else 1)"

# one worker process: the job queue lives in memory and renders one job at a time
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
