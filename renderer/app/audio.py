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


def detect_silences(path: Path, timeout: int = 60, noise_db: int = -35,
                    min_len: float = 0.2) -> list[tuple[float, float]]:
    """Return [(start, end), ...] of quiet stretches, using ffmpeg's silencedetect."""
    out = subprocess.run(
        ["ffmpeg", "-v", "info", "-i", str(path), "-af",
         f"silencedetect=noise={noise_db}dB:d={min_len}", "-f", "null", "-"],
        capture_output=True, text=True, timeout=timeout)
    starts, result = [], []
    for line in out.stderr.splitlines():
        if "silence_start:" in line:
            starts.append(float(line.split("silence_start:")[1].split()[0]))
        elif "silence_end:" in line and starts:
            end = float(line.split("silence_end:")[1].split()[0])
            result.append((starts.pop(), end))
    return result


def choose_cuts(total: float, silences: list[tuple[float, float]], weights: list[int],
                min_seg: float = 0.6) -> list[tuple[float, float]]:
    """Pick len(weights)-1 scene breaks as (pause_start, pause_end) intervals.

    The narration is one TTS take with a pause between scenes. Prefer the longest
    pauses (scene breaks are the longest gaps); if that gives odd segments, fall back
    to text-length proportions snapped to the nearest pause (or a hard cut).
    """
    n = len(weights)
    if n <= 1:
        return []
    inner = [(a, b) for a, b in silences if a > 0.3 and b < total - 0.3]
    longest = sorted(sorted(inner, key=lambda s: s[1] - s[0], reverse=True)[:n - 1])
    if len(longest) == n - 1:
        mids = [0.0] + [(a + b) / 2 for a, b in longest] + [total]
        got = [b - a for a, b in zip(mids, mids[1:])]
        expect = [total * w / sum(weights) for w in weights]
        if all(g >= min_seg for g in got) and all(0.4 * e <= g <= 2.2 * e for e, g in zip(expect, got)):
            return longest
    cuts, acc = [], 0.0
    for w in weights[:-1]:
        acc += total * w / sum(weights)
        near = [s for s in inner if abs((s[0] + s[1]) / 2 - acc) <= 0.8
                and (not cuts or s[0] > cuts[-1][1] + min_seg)]
        cuts.append(min(near, key=lambda s: abs((s[0] + s[1]) / 2 - acc)) if near else (acc, acc))
    return cuts


def split_narration(path: Path, weights: list[int], out_dir: Path, timeout: int) -> list[Path]:
    """Cut one narration file into len(weights) scene files at the chosen pauses.
    Each scene file holds only its speech: the pause around a break is dropped
    (the renderer adds its own tail pause per scene)."""
    total = probe_duration(path)
    silences = detect_silences(path, timeout=timeout)
    cuts = choose_cuts(total, silences, weights)
    lead = next((b for a, b in silences if a <= 0.05), 0.0)            # silence at the very start
    trail = next((a for a, b in silences if b >= total - 0.05), total)  # silence at the very end
    starts = [lead] + [b for a, b in cuts]
    ends = [a for a, b in cuts] + [trail]
    out_dir.mkdir(parents=True, exist_ok=True)
    files = []
    for i, (a, b) in enumerate(zip(starts, ends)):
        b = max(b, a + 0.2)
        f = out_dir / f"seg_{i:02d}.wav"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(path), "-ss", f"{a:.3f}", "-to", f"{b:.3f}",
                        "-ac", "1", "-ar", str(SAMPLE_RATE), str(f)],
                       check=True, timeout=timeout, capture_output=True)
        files.append(f)
    return files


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
