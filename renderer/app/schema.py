"""Storyboard schema. Everything n8n sends is validated here before rendering.

Asset references are *relative paths* inside the assets dir ("characters/farmer.png")
or the uploads dir ("uploads/<id>.wav"). They are resolved and checked by
``resolve_asset`` so a storyboard can never read files outside those folders.
"""
from __future__ import annotations

import re
from pathlib import Path
from typing import Literal, Optional

from pydantic import BaseModel, Field, field_validator, model_validator

HEX_COLOR = re.compile(r"^#[0-9A-Fa-f]{6}$")
SAFE_REL = re.compile(r"^[A-Za-z0-9_\-./]+$")

IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp"}
AUDIO_EXT = {".wav", ".mp3", ".ogg", ".m4a"}


class Brand(BaseModel):
    name: str = Field("CK Online सेंटर", max_length=40)
    tagline: str = Field("मैनपुर, छत्तीसगढ़", max_length=60)
    primary_color: str = "#C0392B"
    accent_color: str = "#F6C445"
    logo: Optional[str] = None

    @field_validator("primary_color", "accent_color")
    @classmethod
    def _color(cls, v: str) -> str:
        if not HEX_COLOR.match(v):
            raise ValueError("color must look like #RRGGBB")
        return v


class Character(BaseModel):
    asset: str
    position: Literal["left", "center", "right"] = "left"
    enter: Literal["slide_left", "slide_right", "pop", "fade", "none"] = "slide_left"
    scale: float = Field(1.0, ge=0.3, le=1.6)


class Bubble(BaseModel):
    text: str = Field(..., min_length=1, max_length=140)
    side: Literal["left", "right"] = "left"
    delay: float = Field(0.4, ge=0, le=10)


class Camera(BaseModel):
    zoom_from: float = Field(1.0, ge=1.0, le=1.4)
    zoom_to: float = Field(1.08, ge=1.0, le=1.4)
    pan_x: float = Field(0.0, ge=-0.1, le=0.1)  # fraction of width, over the scene


class Scene(BaseModel):
    id: str = Field(..., min_length=1, max_length=40)
    narration_audio: Optional[str] = None
    duration: Optional[float] = Field(None, gt=0.5, le=20)
    tail_pad: float = Field(0.35, ge=0, le=2)
    background: str = "#1E2A38"  # color or image asset
    characters: list[Character] = Field(default_factory=list, max_length=3)
    bubble: Optional[Bubble] = None
    headline: Optional[str] = Field(None, max_length=60)
    icon: Optional[str] = None
    subtitle: str = Field("", max_length=400)
    camera: Camera = Field(default_factory=Camera)
    transition: Literal["fade", "none"] = "fade"



class Music(BaseModel):
    asset: str
    volume: float = Field(0.12, ge=0, le=0.6)
    duck: bool = True


class Storyboard(BaseModel):
    title: str = Field(..., min_length=1, max_length=80)
    preset: Literal["1080p", "720p"] = "1080p"
    fps: Literal[24, 25, 30] = 30
    brand: Brand = Field(default_factory=Brand)
    music: Optional[Music] = None
    # One narration for the whole reel (one TTS request). The renderer splits it into
    # scenes at the pauses between them; per-scene narration_audio is then not allowed.
    narration_audio: Optional[str] = None
    scenes: list[Scene] = Field(..., min_length=1, max_length=20)

    @model_validator(mode="after")
    def _checks(self) -> "Storyboard":
        ids = [s.id for s in self.scenes]
        if len(ids) != len(set(ids)):
            raise ValueError("scene ids must be unique")
        for s in self.scenes:
            if self.narration_audio and s.narration_audio:
                raise ValueError(f"scene {s.id}: use either storyboard narration_audio or scene narration_audio")
            if not self.narration_audio and s.narration_audio is None and s.duration is None:
                raise ValueError(f"scene {s.id}: give narration_audio or duration")
        return self

    @property
    def size(self) -> tuple[int, int]:
        return (1080, 1920) if self.preset == "1080p" else (720, 1280)


class AssetError(ValueError):
    pass


def is_color(value: str) -> bool:
    return bool(HEX_COLOR.match(value))


def resolve_asset(ref: str, roots: dict[str, Path], allowed_ext: set[str]) -> Path:
    """Map 'uploads/abc.wav' or 'characters/x.png' to a real file inside an allowed root.

    roots: {"uploads": uploads_dir, "*": assets_dir}. Rejects absolute paths, '..',
    odd characters, wrong extensions and anything that resolves outside its root.
    """
    if not ref or len(ref) > 200 or not SAFE_REL.match(ref) or ref.startswith("/") or ".." in ref:
        raise AssetError(f"bad asset reference: {ref!r}")
    first = ref.split("/", 1)[0]
    if first in roots:
        root = roots[first]
        rel = ref.split("/", 1)[1] if "/" in ref else ""
    else:
        root = roots["*"]
        rel = ref
    path = (root / rel).resolve()
    if root.resolve() not in path.parents:
        raise AssetError(f"asset outside allowed folder: {ref!r}")
    if path.suffix.lower() not in allowed_ext:
        raise AssetError(f"file type not allowed: {ref!r}")
    if not path.is_file():
        raise AssetError(f"asset not found: {ref!r}")
    return path
