"""Veri deposu: kaynakları yükler, olgu tablosunu üretir, bellekte tutar.

İleride kalıcı katmana (DuckDB/Postgres) geçişte yalnızca bu sınıf değişir;
API ve MetricsEngine aynı kalır.
"""
from __future__ import annotations

import logging
import threading
from datetime import datetime

from app.core.config import Settings, get_settings, load_rules, load_sources
from app.ingestion.registry import load_all
from app.metrics.engine import MetricsEngine
from app.pipeline.attendance import build_fact

log = logging.getLogger(__name__)


class DataStore:
    def __init__(self, settings: Settings | None = None):
        self.settings = settings or get_settings()
        self._lock = threading.Lock()
        self.engine: MetricsEngine | None = None
        self.loaded_at: datetime | None = None
        self.notes: list[str] = []
        self.stats: dict = {}

    def reload(self) -> dict:
        with self._lock:
            rules = load_rules(self.settings.rules_file)
            raw = load_all(load_sources(self.settings.sources_file), self.settings)
            fact, cal = build_fact(raw, rules)
            self.engine = MetricsEngine(fact, cal, raw.bookings, rules)
            self.loaded_at = datetime.now()
            self.notes = raw.notes
            self.stats = {
                "booking_pairs": int(len(raw.bookings)),
                "employees": int(raw.employees["employee_id"].nunique()),
                "absence_rows": int(len(raw.absences)),
                "files": sorted(raw.bookings["source_file"].dropna().unique().tolist()),
            }
            log.info("Veri yüklendi: %s", self.stats)
            return self.status()

    def status(self) -> dict:
        return {"loaded_at": self.loaded_at.isoformat() if self.loaded_at else None,
                "notes": self.notes, **self.stats}

    def get(self) -> MetricsEngine:
        if self.engine is None:
            self.reload()
        return self.engine  # type: ignore[return-value]


store = DataStore()
