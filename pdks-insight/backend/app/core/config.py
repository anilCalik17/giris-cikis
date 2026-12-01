"""Uygulama ayarları (ortam değişkenleri / .env) ve YAML konfigürasyon yükleyicileri."""
from __future__ import annotations

from datetime import time
from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="PDKS_", env_file=".env", extra="ignore")

    project_root: Path = PROJECT_ROOT
    sources_file: Path = BACKEND_DIR / "config" / "sources.yaml"
    rules_file: Path = BACKEND_DIR / "config" / "rules.yaml"
    cors_origins: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]
    log_level: str = "INFO"

    @field_validator("sources_file", "rules_file", mode="after")
    @classmethod
    def _rel_to_backend(cls, v: Path) -> Path:
        return v if v.is_absolute() else BACKEND_DIR / v

    def resolve(self, p: str | Path) -> Path:
        p = Path(p)
        return p if p.is_absolute() else self.project_root / p


def _parse_hhmm(v: Any) -> time:
    if isinstance(v, time):
        return v
    h, m = str(v).split(":")
    return time(int(h), int(m))


class Thresholds(BaseModel):
    late_after: time
    early_before: time
    overtime_after: time
    night_start: time
    night_end: time

    _hhmm = field_validator("*", mode="before")(_parse_hhmm)


class Bucket(BaseModel):
    key: str
    label: str
    min: float
    max: float


class CalendarRules(BaseModel):
    weekend_days: list[int] = [5, 6]
    half_day_holiday_is_workday: bool = True


class Rules(BaseModel):
    calendar: CalendarRules = CalendarRules()
    thresholds: Thresholds
    duration_basis: str = Field("net", pattern="^(net|span)$")
    min_days_for_reliable_average: int = Field(30, ge=0)
    missing_swipe_warn_ratio: float = Field(0.10, ge=0, le=1)
    work_hour_buckets: list[Bucket]
    status_precedence: list[str] = ["office", "travel", "remote", "leave"]
    absence_type_map: dict[str, str] = {}


class SourceSpec(BaseModel):
    kind: str
    optional: bool = False
    params: dict[str, Any] = {}


class SourcesConfig(BaseModel):
    bookings: SourceSpec
    employees: SourceSpec | None = None
    absences: SourceSpec | None = None
    holidays: SourceSpec | None = None


@lru_cache
def get_settings() -> Settings:
    return Settings()


def load_rules(path: Path | None = None) -> Rules:
    path = path or get_settings().rules_file
    return Rules.model_validate(yaml.safe_load(Path(path).read_text(encoding="utf-8")))


def load_sources(path: Path | None = None) -> SourcesConfig:
    path = path or get_settings().sources_file
    return SourcesConfig.model_validate(yaml.safe_load(Path(path).read_text(encoding="utf-8")))
