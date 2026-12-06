"""Motion-comic renderer: storyboard JSON -> MP4 + thumbnail + SRT.

How a frame is made (per scene):
  world layer  = background + characters (entrance animation + gentle idle bob)
  camera       = slow zoom/pan applied to the world layer only
  UI layer     = brand header, headline, speech bubble, icon, subtitle (never zoomed,
                 so text always stays sharp and readable)
  transition   = short cross-fade from the previous scene's last frame
Frames are piped as raw RGB into one ffmpeg process that also mixes the audio.
"""
from __future__ import annotations

import json
import math
import subprocess
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

from PIL import Image, ImageDraw

from . import audio as aud
from .config import Settings
from .schema import AUDIO_EXT, IMAGE_EXT, AssetError, Storyboard, is_color, resolve_asset
from .text import hex_rgb, speech_bubble, split_subtitles, text_block, time_subtitles, write_srt


class RenderCancelled(Exception):
    pass


class RenderTimeout(Exception):
    pass


def ease_out_back(p: float) -> float:
    c1, c3 = 1.70158, 2.70158
    p = min(max(p, 0.0), 1.0)
    return 1 + c3 * (p - 1) ** 3 + c1 * (p - 1) ** 2


def ease_out_cubic(p: float) -> float:
    p = min(max(p, 0.0), 1.0)
    return 1 - (1 - p) ** 3


@dataclass
class SceneTiming:
    start: float
    duration: float
    speech: float


@dataclass
class PreparedScene:
    timing: SceneTiming
    background: Image.Image
    characters: list[dict] = field(default_factory=list)
    headline: Image.Image | None = None
    bubble: Image.Image | None = None
    bubble_pos: tuple[int, int] = (0, 0)
    bubble_delay: float = 0.4
    icon: Image.Image | None = None
    subs: list[tuple[float, float, Image.Image]] = field(default_factory=list)


class Renderer:
    def __init__(self, settings: Settings):
        self.s = settings
        self.roots = {"uploads": settings.uploads_dir, "*": settings.assets_dir}

    # ---------- public ----------
    def render(self, sb: Storyboard, out_dir: Path, work_dir: Path,
               progress: Callable[[float, str], None] = lambda p, m: None,
               cancel: threading.Event | None = None) -> dict:
        cancel = cancel or threading.Event()
        deadline = time.monotonic() + self.s.job_timeout_s
        out_dir.mkdir(parents=True, exist_ok=True)
        work_dir.mkdir(parents=True, exist_ok=True)
        W, H = sb.size
        self.W, self.H, self.k = W, H, W / 1080  # k scales every layout constant

        progress(0.02, "validating assets")
        scene_audio: list[Path | None] = [
            self._asset(sc.narration_audio, AUDIO_EXT) if sc.narration_audio else None for sc in sb.scenes]
        if sb.narration_audio:
            # one TTS take for the whole reel -> cut at the pauses between scenes
            whole = self._asset(sb.narration_audio, AUDIO_EXT)
            weights = [max(len((sc.subtitle or "").replace(" ", "")), 1) for sc in sb.scenes]
            scene_audio = aud.split_narration(whole, weights, work_dir / "segments", timeout=self._left(deadline))
        timings = self._timings(sb, scene_audio)
        total = sum(t.duration for t in timings)
        if total > self.s.max_total_duration_s:
            raise AssetError(f"total duration {total:.1f}s exceeds limit {self.s.max_total_duration_s}s")

        progress(0.05, "building narration")
        narration = work_dir / "narration.wav"
        segments = [(path, tm.duration) for path, tm in zip(scene_audio, timings)]
        aud.build_narration(segments, narration, timeout=self._left(deadline))

        progress(0.10, "preparing scenes")
        header = self._header(sb)
        footer = self._footer(sb)
        scenes = [self._prepare(sb, sc, tm) for sc, tm in zip(sb.scenes, timings)]

        srt_entries = []
        for sc, tm in zip(sb.scenes, timings):
            speak = tm.speech if tm.speech > 0 else max(tm.duration - 0.4, 0.5)
            srt_entries += time_subtitles(split_subtitles(sc.subtitle), tm.start + 0.1, speak)
        write_srt(srt_entries, out_dir / "subtitles.srt")

        video = out_dir / "reel.mp4"
        log_path = work_dir / "ffmpeg.log"
        cmd = self._ffmpeg_cmd(sb, narration, total, video)
        progress(0.12, "rendering frames")
        fps = sb.fps
        n_total = sum(int(round(t.duration * fps)) for t in timings)
        done = 0
        thumb_saved = False
        prev_last: Image.Image | None = None
        with open(log_path, "wb") as log:
            proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=log)
            try:
                for sc_model, sc in zip(sb.scenes, scenes):
                    n = int(round(sc.timing.duration * fps))
                    last = None
                    for f in range(n):
                        if cancel.is_set():
                            raise RenderCancelled()
                        if time.monotonic() > deadline:
                            raise RenderTimeout()
                        t = f / fps
                        frame = self._frame(sc, sc_model, t, header, footer)
                        if sc_model.transition == "fade" and prev_last is not None and t < 0.3:
                            frame = Image.blend(prev_last, frame, t / 0.3)
                        proc.stdin.write(frame.tobytes())
                        if not thumb_saved and t >= min(1.4, sc.timing.duration * 0.7):
                            self._thumbnail(frame, sb, out_dir / "thumbnail.jpg")
                            thumb_saved = True
                        last = frame
                        done += 1
                        if done % fps == 0:
                            progress(0.12 + 0.83 * done / n_total, "rendering frames")
                    prev_last = last
                proc.stdin.close()
                rc = proc.wait(timeout=max(self._left(deadline), 5))
            except BaseException:
                proc.kill()
                proc.wait()
                raise
        if rc != 0:
            tail = log_path.read_text(errors="replace")[-1500:]
            raise RuntimeError(f"ffmpeg failed (code {rc}): {tail}")

        meta = {
            "title": sb.title,
            "duration_s": round(total, 2),
            "resolution": f"{W}x{H}",
            "fps": fps,
            "scenes": [{"id": s.id, "start": round(t.start, 2), "duration": round(t.duration, 2)}
                       for s, t in zip(sb.scenes, timings)],
            "files": {"video": "reel.mp4", "thumbnail": "thumbnail.jpg", "subtitles": "subtitles.srt"},
        }
        (out_dir / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
        progress(1.0, "done")
        return meta

    # ---------- planning ----------
    def _left(self, deadline: float) -> int:
        left = int(deadline - time.monotonic())
        if left <= 0:
            raise RenderTimeout()
        return left

    def _asset(self, ref: str, exts: set[str]) -> Path:
        return resolve_asset(ref, self.roots, exts)

    def _timings(self, sb: Storyboard, scene_audio: list[Path | None]) -> list[SceneTiming]:
        out, t = [], 0.0
        for sc, path in zip(sb.scenes, scene_audio):
            speech = 0.0
            if path is not None:
                speech = aud.probe_duration(path)
            dur = speech + sc.tail_pad if speech else 0.0
            if sc.duration:
                dur = max(dur, sc.duration)
            dur = max(dur, 1.0)
            out.append(SceneTiming(start=t, duration=dur, speech=speech))
            t += dur
        return out

    # ---------- static layers ----------
    def _background(self, ref: str) -> Image.Image:
        W, H = self.W, self.H
        if is_color(ref):
            top = hex_rgb(ref)
            img = Image.new("RGB", (W, H), top[:3])
            # soft vertical gradient so flat colors don't look dead
            grad = Image.linear_gradient("L").resize((W, H))
            dark = Image.new("RGB", (W, H), tuple(max(c - 45, 0) for c in top[:3]))
            return Image.composite(dark, img, grad)
        src = Image.open(self._asset(ref, IMAGE_EXT)).convert("RGB")
        scale = max(W / src.width, H / src.height)
        src = src.resize((math.ceil(src.width * scale), math.ceil(src.height * scale)), Image.LANCZOS)
        x, y = (src.width - W) // 2, (src.height - H) // 2
        return src.crop((x, y, x + W, y + H))

    def _header(self, sb: Storyboard) -> tuple[Image.Image, tuple[int, int]]:
        k = self.k
        b = sb.brand
        name = text_block(b.name, self.s.font_bold, int(40 * k), int(700 * k),
                          fill=hex_rgb(b.primary_color), bg=(255, 255, 255, 245),
                          pad=(int(26 * k), int(10 * k)), radius=int(30 * k))
        tag = text_block(b.tagline, self.s.font_regular, int(28 * k), int(500 * k),
                         fill=(255, 255, 255, 235), bg=(0, 0, 0, 120),
                         pad=(int(18 * k), int(8 * k)), radius=int(22 * k))
        gap = int(16 * k)
        if b.logo:
            # the logo already carries the brand name, so show logo + place only
            logo = Image.open(self._asset(b.logo, IMAGE_EXT)).convert("RGBA")
            lh = int(150 * k)
            logo = logo.resize((int(logo.width * lh / logo.height), lh), Image.LANCZOS)
            w, h = logo.width + gap + tag.width, lh
            img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
            img.alpha_composite(logo, (0, 0))
            img.alpha_composite(tag, (logo.width + gap, (h - tag.height) // 2))
            return img, (int(36 * k), int(36 * k))
        w = name.width + gap + tag.width
        h = max(name.height, tag.height)
        img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        img.alpha_composite(name, (0, (h - name.height) // 2))
        img.alpha_composite(tag, (name.width + gap, (h - tag.height) // 2))
        return img, (int(40 * k), int(56 * k))

    def _footer(self, sb: Storyboard) -> tuple[Image.Image, tuple[int, int]]:
        k = self.k
        band_h = int(96 * k)
        img = Image.new("RGBA", (self.W, band_h), hex_rgb(sb.brand.primary_color, 235))
        label = text_block(f"{sb.brand.name} • {sb.brand.tagline}", self.s.font_bold, int(32 * k),
                           self.W, fill=hex_rgb(sb.brand.accent_color), pad=(0, 0))
        img.alpha_composite(label, ((self.W - label.width) // 2, (band_h - label.height) // 2))
        return img, (0, self.H - band_h)

    def _prepare(self, sb: Storyboard, sc, tm: SceneTiming) -> PreparedScene:
        W, H, k = self.W, self.H, self.k
        ps = PreparedScene(timing=tm, background=self._background(sc.background))
        # characters stand on a "floor" above the subtitle zone
        floor = int(H * 0.79)
        for i, ch in enumerate(sc.characters):
            img = Image.open(self._asset(ch.asset, IMAGE_EXT)).convert("RGBA")
            target_h = int(H * 0.46 * ch.scale)
            img = img.resize((max(1, int(img.width * target_h / img.height)), target_h), Image.LANCZOS)
            if ch.position == "left":
                x = int(W * 0.03)
            elif ch.position == "right":
                x = W - img.width - int(W * 0.03)
            else:
                x = (W - img.width) // 2
            ps.characters.append({"img": img, "x": x, "y": floor - img.height,
                                  "enter": ch.enter, "delay": 0.12 * i, "phase": i * 1.7})
        if sc.headline:
            ps.headline = text_block(sc.headline, self.s.font_bold, int(66 * k), int(W * 0.88),
                                     fill=(255, 255, 255, 255), bg=hex_rgb(sb.brand.accent_color),
                                     pad=(int(34 * k), int(18 * k)), radius=int(28 * k))
        if sc.bubble:
            ps.bubble = speech_bubble(sc.bubble.text, self.s.font_bold, int(46 * k), int(W * 0.62),
                                      tail=sc.bubble.side)
            bx = int(W * 0.06) if sc.bubble.side == "left" else W - ps.bubble.width - int(W * 0.06)
            # sit the bubble just above the tallest character's head
            heads = [c["y"] for c in ps.characters] or [int(H * 0.45)]
            by = max(min(heads) - ps.bubble.height - int(10 * k), int(H * 0.20))
            ps.bubble_pos = (bx, by)
            ps.bubble_delay = sc.bubble.delay
        if sc.icon:
            icon = Image.open(self._asset(sc.icon, IMAGE_EXT)).convert("RGBA")
            size = int(150 * k)
            ps.icon = icon.resize((size, size), Image.LANCZOS)
        speak = tm.speech if tm.speech > 0 else max(tm.duration - 0.4, 0.5)
        for a, b, txt in time_subtitles(split_subtitles(sc.subtitle), 0.1, speak):
            patch = text_block(txt, self.s.font_bold, int(50 * k), int(W * 0.9),
                               fill=(255, 255, 255, 255), bg=(10, 10, 20, 200),
                               pad=(int(30 * k), int(16 * k)), radius=int(22 * k),
                               stroke=0)
            ps.subs.append((a, b, patch))
        return ps

    # ---------- per frame ----------
    def _frame(self, ps: PreparedScene, sc, t: float, header, footer) -> Image.Image:
        W, H, k = self.W, self.H, self.k
        world = ps.background.copy()
        for ch in ps.characters:
            p = (t - ch["delay"]) / 0.6
            if p <= 0 and ch["enter"] != "none":
                continue
            img, x, y = ch["img"], ch["x"], ch["y"]
            y += int(math.sin(t * 2.2 + ch["phase"]) * 5 * k)  # idle breathing
            e = ch["enter"]
            if e == "slide_left" and p < 1:
                x = int(-img.width + (x + img.width) * ease_out_cubic(p))
            elif e == "slide_right" and p < 1:
                x = int(W - (W - x) * ease_out_cubic(p))
            elif e == "pop" and p < 1:
                s = max(ease_out_back(p), 0.05)
                sw, sh = max(1, int(img.width * s)), max(1, int(img.height * s))
                x, y = x + (img.width - sw) // 2, y + (img.height - sh)
                img = img.resize((sw, sh), Image.BILINEAR)
            elif e == "fade" and p < 1:
                a = img.getchannel("A").point(lambda v, q=ease_out_cubic(p): int(v * q))
                img = img.copy()
                img.putalpha(a)
            world.paste(img, (x, y), img)

        cam = sc.camera
        prog = t / ps.timing.duration
        z = cam.zoom_from + (cam.zoom_to - cam.zoom_from) * ease_out_cubic(prog)
        if z > 1.001 or abs(cam.pan_x) > 0.0005:
            cw, ch_ = W / z, H / z
            cx = W / 2 + cam.pan_x * W * prog
            cx = min(max(cx, cw / 2), W - cw / 2)
            box = (cx - cw / 2, (H - ch_) / 2, cx + cw / 2, (H + ch_) / 2)
            frame = world.resize((W, H), Image.BILINEAR, box=box)
        else:
            frame = world

        # UI layer (not zoomed)
        frame.paste(header[0], header[1], header[0])
        if ps.headline is not None:
            p = (t - 0.15) / 0.45
            if p > 0:
                img = ps.headline
                if p < 1:
                    s = max(ease_out_back(p), 0.05)
                    img = img.resize((max(1, int(img.width * s)), max(1, int(img.height * s))), Image.BILINEAR)
                hx = (W - img.width) // 2
                hy = int(230 * k) + (ps.headline.height - img.height) // 2
                frame.paste(img, (hx, hy), img)
        if ps.bubble is not None:
            p = (t - ps.bubble_delay) / 0.35
            if p > 0:
                img = ps.bubble
                bx, by = ps.bubble_pos
                if p < 1:
                    s = max(ease_out_back(p), 0.05)
                    sw, sh = max(1, int(img.width * s)), max(1, int(img.height * s))
                    bx += (img.width - sw) // 2
                    by += img.height - sh
                    img = img.resize((sw, sh), Image.BILINEAR)
                frame.paste(img, (bx, by), img)
        if ps.icon is not None:
            p = (t - 0.7) / 0.5
            if p > 0:
                ix = W - ps.icon.width - int(60 * k)
                base_y = int(H * 0.30)
                iy = base_y - int((1 - ease_out_back(p)) * 120 * k) if p < 1 else \
                    base_y + int(math.sin(t * 3) * 6 * k)
                frame.paste(ps.icon, (ix, iy), ps.icon)
        for a, b, patch in ps.subs:
            if a <= t < b:
                frame.paste(patch, ((W - patch.width) // 2, int(H * 0.815)), patch)
                break
        frame.paste(footer[0], footer[1], footer[0])
        return frame

    def _thumbnail(self, frame: Image.Image, sb: Storyboard, path: Path) -> None:
        W, H, k = self.W, self.H, self.k
        img = frame.copy()
        shade = Image.new("RGBA", (W, int(H * 0.30)), (0, 0, 0, 150))
        img.paste(shade, (0, int(H * 0.36)), shade)
        title = text_block(sb.title, self.s.font_bold, int(86 * k), int(W * 0.9),
                           fill=(255, 255, 255, 255), stroke=int(4 * k), stroke_fill=(0, 0, 0, 255))
        img.paste(title, ((W - title.width) // 2, int(H * 0.51) - title.height // 2), title)
        img.save(path, "JPEG", quality=88)

    # ---------- ffmpeg ----------
    def _ffmpeg_cmd(self, sb: Storyboard, narration: Path, total: float, out: Path) -> list[str]:
        W, H = sb.size
        cmd = ["ffmpeg", "-y", "-v", "error", "-threads", "2",
               "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(sb.fps), "-i", "pipe:0",
               "-i", str(narration)]
        afilter = "[1:a]loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000[nar]"
        if sb.music:
            music = self._asset(sb.music.asset, AUDIO_EXT)
            cmd += ["-stream_loop", "-1", "-i", str(music)]
            mus = f"[2:a]aresample=48000,aformat=channel_layouts=mono,volume={sb.music.volume:.3f}[mus]"
            if sb.music.duck:
                afilter += (f";[nar]asplit=2[n1][n2];{mus};"
                            "[mus][n2]sidechaincompress=threshold=0.02:ratio=6:attack=15:release=350[duck];"
                            "[n1][duck]amix=inputs=2:duration=first:normalize=0[aout]")
            else:
                afilter += f";{mus};[nar][mus]amix=inputs=2:duration=first:normalize=0[aout]"
        else:
            afilter += ";[nar]anull[aout]"
        cmd += ["-filter_complex", afilter, "-map", "0:v", "-map", "[aout]",
                "-c:v", "libx264", "-preset", self.s.x264_preset, "-crf", "21",
                "-pix_fmt", "yuv420p", "-profile:v", "high",
                "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
                "-t", f"{total:.3f}", "-movflags", "+faststart", str(out)]
        return cmd
