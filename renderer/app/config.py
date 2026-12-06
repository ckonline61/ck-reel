"""Runtime configuration, read once from environment variables."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    api_token: str
    assets_dir: Path
    data_dir: Path
    font_regular: Path
    font_bold: Path
    job_timeout_s: int
    max_upload_mb: int
    retention_days: int
    max_total_duration_s: int
    x264_preset: str

    @property
    def uploads_dir(self) -> Path:
        return self.data_dir / "uploads"

    @property
    def outputs_dir(self) -> Path:
        return self.data_dir / "outputs"

    @property
    def work_dir(self) -> Path:
        return self.data_dir / "work"


def load_settings() -> Settings:
    base = Path(__file__).resolve().parent.parent
    return Settings(
        api_token=os.environ.get("RENDER_API_TOKEN", ""),
        assets_dir=Path(os.environ.get("ASSETS_DIR", base / "assets")).resolve(),
        data_dir=Path(os.environ.get("DATA_DIR", base / "data")).resolve(),
        font_regular=Path(os.environ.get(
            "FONT_REGULAR", "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Regular.ttf")),
        font_bold=Path(os.environ.get(
            "FONT_BOLD", "/usr/share/fonts/truetype/noto/NotoSansDevanagari-Bold.ttf")),
        job_timeout_s=_int("JOB_TIMEOUT_SECONDS", 900),
        max_upload_mb=_int("MAX_UPLOAD_MB", 25),
        retention_days=_int("RETENTION_DAYS", 30),
        max_total_duration_s=_int("MAX_TOTAL_DURATION_SECONDS", 90),
        x264_preset=os.environ.get("X264_PRESET", "veryfast"),
    )
