"""Devanagari-safe text drawing.

Pillow is built with libraqm, which does proper Indic shaping (matras, conjuncts like
क्ष / ज्ञ / र्य). FFmpeg's drawtext does not shape Devanagari correctly, so all text is
drawn here as transparent PNG patches and then pasted onto frames.
"""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, features

RAQM = ImageFont.Layout.RAQM if features.check("raqm") else ImageFont.Layout.BASIC


@lru_cache(maxsize=64)
def font(path: str, size: int) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(path, size, layout_engine=RAQM)


class FontPair:
    """Devanagari font + matching Latin font (Noto Sans Devanagari has no Latin letters).

    'NotoSansDevanagari-Bold.ttf' pairs with 'NotoSans-Bold.ttf' in the same folder.
    Text is split into script runs and each run is shaped with the right font, so mixed
    lines like "CK Online सेंटर" or "udyamregistration.gov.in पर" render correctly.
    """

    def __init__(self, deva_path: str | Path, size: int):
        deva_path = Path(deva_path)
        latin = deva_path.with_name(deva_path.name.replace("Devanagari", ""))
        self.deva = font(str(deva_path), size)
        self.latin = font(str(latin), size) if latin.exists() and latin != deva_path else self.deva
        a1, d1 = self.deva.getmetrics()
        a2, d2 = self.latin.getmetrics()
        self.ascent, self.descent = max(a1, a2), max(d1, d2)
        self.line_height = int((self.ascent + self.descent) * 1.08)


def _is_deva(ch: str) -> bool:
    o = ord(ch)
    return 0x0900 <= o <= 0x097F or 0x1CD0 <= o <= 0x1CFF or 0xA8E0 <= o <= 0xA8FF or o in (0x200C, 0x200D)


def runs(text: str) -> list[tuple[str, bool]]:
    """Split into (chunk, is_devanagari). Spaces stay with the run they are in."""
    out: list[tuple[str, bool]] = []
    cur, cur_deva = "", None
    for ch in text:
        if ch.isspace():
            cur += ch
            continue
        d = _is_deva(ch)
        if cur_deva is None or d == cur_deva:
            cur += ch
            cur_deva = d
        else:
            out.append((cur, cur_deva))
            cur, cur_deva = ch, d
    if cur:
        out.append((cur, bool(cur_deva)))
    return out


_PROBE = ImageDraw.Draw(Image.new("RGB", (8, 8)))


def measure(text: str, fp: FontPair) -> int:
    return int(sum(_PROBE.textlength(t, font=fp.deva if d else fp.latin) for t, d in runs(text)))


def draw_text(d: ImageDraw.ImageDraw, x: float, baseline: float, text: str, fp: FontPair,
              fill, stroke: int = 0, stroke_fill=(0, 0, 0, 255)) -> float:
    """Draw mixed-script text on a common baseline; returns the x after the text."""
    for t, is_deva in runs(text):
        f = fp.deva if is_deva else fp.latin
        d.text((x, baseline), t, font=f, fill=fill, anchor="ls",
               stroke_width=stroke, stroke_fill=stroke_fill)
        x += d.textlength(t, font=f)
    return x


def hex_rgb(value: str, alpha: int = 255) -> tuple[int, int, int, int]:
    value = value.lstrip("#")
    return (int(value[0:2], 16), int(value[2:4], 16), int(value[4:6], 16), alpha)


def wrap(text: str, fp: FontPair, max_width: int) -> list[str]:
    """Greedy word wrap measured with the shaped text width."""
    lines: list[str] = []
    for para in text.split("\n"):
        words = para.split()
        line = ""
        for word in words:
            trial = f"{line} {word}".strip()
            if measure(trial, fp) <= max_width or not line:
                line = trial
            else:
                lines.append(line)
                line = word
        if line:
            lines.append(line)
    return lines or [""]


def text_block(text: str, font_path: Path, size: int, max_width: int, *,
               fill=(255, 255, 255, 255), bg=None, pad=(28, 18), radius=24,
               stroke: int = 0, stroke_fill=(0, 0, 0, 255), align="center",
               highlight: set[str] | None = None, highlight_fill=None) -> Image.Image:
    """Render wrapped text into a tight RGBA patch, optionally on a rounded box."""
    fp = FontPair(font_path, size)
    lines = wrap(text, fp, max_width - 2 * pad[0])
    lh = fp.line_height
    widths = [measure(l, fp) for l in lines]
    w = max(widths) + 2 * pad[0] + 2 * stroke
    h = lh * len(lines) + 2 * pad[1] + 2 * stroke
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if bg is not None:
        d.rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, fill=bg)
    top = pad[1] + stroke
    for line, lw in zip(lines, widths):
        x = (w - lw) // 2 if align == "center" else pad[0] + stroke
        baseline = top + (lh - (fp.ascent + fp.descent)) / 2 + fp.ascent
        if highlight:
            # word by word so key words can take the accent color
            for i, word in enumerate(line.split(" ")):
                piece = word if i == 0 else " " + word
                color = highlight_fill if _clean(word) in highlight else fill
                x = draw_text(d, x, baseline, piece, fp, color, stroke, stroke_fill)
        else:
            draw_text(d, x, baseline, line, fp, fill, stroke, stroke_fill)
        top += lh
    return img


def _clean(word: str) -> str:
    return re.sub(r"[।,!?.:;\"'()]", "", word)


def speech_bubble(text: str, font_path: Path, size: int, max_width: int,
                  tail: str = "left") -> Image.Image:
    """White comic speech bubble with a dark outline and a tail."""
    body = text_block(text, font_path, size, max_width, fill=(25, 25, 35, 255),
                      bg=(255, 255, 255, 255), pad=(34, 24), radius=40)
    tail_h = 46
    w, h = body.size
    out = Image.new("RGBA", (w + 8, h + tail_h + 8), (0, 0, 0, 0))
    d = ImageDraw.Draw(out)
    tx = int(w * 0.22) if tail == "left" else int(w * 0.78)
    tip = (tx - 30, h + tail_h) if tail == "left" else (tx + 30, h + tail_h)
    # outline: draw slightly larger dark shapes first
    d.rounded_rectangle((0, 0, w + 7, h + 7), radius=44, fill=(25, 25, 35, 255))
    d.polygon([(tx - 26, h - 4), (tx + 26, h - 4), (tip[0], tip[1] + 6)], fill=(25, 25, 35, 255))
    d.polygon([(tx - 20, h - 6), (tx + 20, h - 6), tip], fill=(255, 255, 255, 255))
    out.alpha_composite(body, (4, 4))
    d.polygon([(tx - 18, h - 2), (tx + 18, h - 2), (tip[0], tip[1] - 4)], fill=(255, 255, 255, 255))
    return out


def split_subtitles(text: str, max_words: int = 6) -> list[str]:
    """Break narration into short readable chunks, preferring sentence/comma breaks."""
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return []
    parts = re.split(r"(?<=[।?!,])\s+", text)
    chunks: list[str] = []
    for part in parts:
        words = [w for w in part.split(" ") if w]
        if not words:
            continue
        # balanced split: 9 words with max 6 -> 5 + 4, never 6 + 3 or a lone word
        n = -(-len(words) // max_words)
        size = -(-len(words) // n)
        for i in range(0, len(words), size):
            chunks.append(" ".join(words[i:i + size]))
    # glue a very short tail (e.g. "है?") onto the chunk before it
    merged: list[str] = []
    for c in chunks:
        if merged and len(c.split()) <= 2 and len(merged[-1].split()) + len(c.split()) <= max_words + 2:
            merged[-1] = f"{merged[-1]} {c}"
        else:
            merged.append(c)
    return merged


def time_subtitles(chunks: list[str], start: float, speech_dur: float) -> list[tuple[float, float, str]]:
    """Spread chunks over the spoken duration proportionally to their length.

    TTS APIs do not return word timestamps, so this is an estimate: longer chunks get
    more screen time. Good enough for short Hindi lines; check the preview.
    """
    if not chunks:
        return []
    weights = [max(len(c.replace(" ", "")), 1) for c in chunks]
    total = sum(weights)
    out, t = [], start
    for c, w in zip(chunks, weights):
        d = speech_dur * w / total
        out.append((t, t + d, c))
        t += d
    return out


def srt_time(t: float) -> str:
    ms = int(round(t * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02}:{m:02}:{s:02},{ms:03}"


def write_srt(entries: list[tuple[float, float, str]], path: Path) -> None:
    lines = []
    for i, (a, b, txt) in enumerate(entries, 1):
        lines += [str(i), f"{srt_time(a)} --> {srt_time(b)}", txt, ""]
    path.write_text("\n".join(lines), encoding="utf-8")
