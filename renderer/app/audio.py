"""Audio helpers. All ffmpeg/ffprobe calls use argument lists (never a shell string),
and every path passed in has already been validated by schema.resolve_asset."""
from __future__ import annotations

import subprocess
import wave
from pathlib import Path

SAMPLE_RATE = 48000


def probe_duration(path: Path, timeout: int = 30) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration",
         "-of", "default=noprint_wrappers=1:nokey=1", str(path)],
        capture_output=True, text=True, timeout=timeout, check=True)
    return float(out.stdout.strip())


def pcm_to_wav(pcm: bytes, path: Path, rate: int = 24000, channels: int = 1) -> None:
    """Gemini TTS returns raw 16-bit little-endian PCM; wrap it in a WAV header."""
    with wave.open(str(path), "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(pcm)


def build_narration(segments: list[tuple[Path | None, float]], out: Path, timeout: int) -> None:
    """Concatenate per-scene narration, each padded/trimmed to its scene duration.

    segments: [(audio_path_or_None, scene_duration_seconds), ...]
    Scenes without audio become silence of the given length.
    """
    args = ["ffmpeg", "-y", "-v", "error"]
    filters, labels, idx = [], [], 0
    for i, (path, dur) in enumerate(segments):
        if path is None:
            filters.append(
                f"anullsrc=r={SAMPLE_RATE}:cl=mono,atrim=0:{dur:.3f}[a{i}]")
        else:
            args += ["-i", str(path)]
            filters.append(
                f"[{idx}:a]aresample={SAMPLE_RATE},aformat=channel_layouts=mono,"
                f"apad=whole_dur={dur:.3f},atrim=0:{dur:.3f}[a{i}]")
            idx += 1
        labels.append(f"[a{i}]")
    filters.append("".join(labels) + f"concat=n={len(segments)}:v=0:a=1[out]")
    args += ["-filter_complex", ";".join(filters), "-map", "[out]",
             "-c:a", "pcm_s16le", str(out)]
    subprocess.run(args, check=True, timeout=timeout, capture_output=True)
