"""Veri deposu: kaynakları yükler, olgu tablosunu üretir, bellekte tutar.

İleride kalıcı katmana (DuckDB/Postgres) geçişte yalnızca bu sınıf değişir;
API ve MetricsEngine aynı kalır.

Kaynak dosyalar (PDKS raporları, HR master, izin dosyası, sources/rules YAML) izlenir:
bir dosya eklenir, silinir veya değişirse bir sonraki istekte veri otomatik yeniden yüklenir.
Böylece ör. `data/reference/hr_master.xlsx` klasöre bırakıldığında yeniden başlatma gerekmez.
"""
from __future__ import annotations

import logging
import os
import threading
import time
from datetime import datetime

from app.core.config import Settings, get_settings, load_rules, load_sources
from app.ingestion.booking_evaluation_excel import source_files
from app.ingestion.registry import load_all
from app.metrics.engine import MetricsEngine
from app.pipeline.attendance import build_fact

log = logging.getLogger(__name__)

CHECK_INTERVAL_S = 5.0  # dosya değişikliği kontrolü en fazla bu sıklıkta yapılır


class DataStore:
    def __init__(self, settings: Settings | None = None):
        self.settings = settings or get_settings()
        self._lock = threading.Lock()
        self.engine: MetricsEngine | None = None
        self.loaded_at: datetime | None = None
        self.notes: list[str] = []
        self.stats: dict = {}
        self.available: dict[str, bool] = {}
        self.last_error: str | None = None
        self._fingerprint: tuple | None = None
        self._checked_at = 0.0

    # ------------------------------------------------------------------ #
    def _source_fingerprint(self) -> tuple:
        """İzlenen tüm dosyaların (yol, mtime, boyut) listesi; dosya eklenince/değişince farklılaşır."""
        paths = {str(self.settings.sources_file), str(self.settings.rules_file)}
        try:
            cfg = load_sources(self.settings.sources_file)
            for spec in (cfg.bookings, cfg.employees, cfg.absences, cfg.holidays):
                if spec is not None and "path" in spec.params:
                    paths.update(source_files(str(self.settings.resolve(spec.params["path"]))))
        except Exception:  # bozuk YAML: yalnız YAML dosyalarını izle, reload hatası ayrıca raporlanır
            pass
        out = []
        for p in sorted(paths):
            try:
                st = os.stat(p)
                out.append((p, st.st_mtime_ns, st.st_size))
            except FileNotFoundError:
                continue
        return tuple(out)

    def reload(self) -> dict:
        with self._lock:
            fp = self._source_fingerprint()
            rules = load_rules(self.settings.rules_file)
            raw = load_all(load_sources(self.settings.sources_file), self.settings)
            fact, cal = build_fact(raw, rules)
            self.engine = MetricsEngine(fact, cal, raw.bookings, rules)
            self.loaded_at = datetime.now()
            self.notes = raw.notes
            self.available = raw.available
            self.last_error = None
            self._fingerprint = fp
            self._checked_at = time.monotonic()
            self.stats = {
                "booking_pairs": int(len(raw.bookings)),
                "employees": int(raw.employees["employee_id"].nunique()),
                "absence_rows": int(len(raw.absences)),
                "files": sorted(raw.bookings["source_file"].dropna().unique().tolist()),
            }
            log.info("Veri yüklendi: %s", self.stats)
            return self.status()

    def refresh_if_changed(self) -> None:
        """Kaynak dosyalar son yüklemeden beri değiştiyse yeniden yükle.

        Yükleme başarısız olursa (ör. dosya kopyalanırken yarım kalmışsa) önceki veri
        kullanılmaya devam eder; dosya tekrar değişince yeniden denenir.
        """
        if self.engine is None or time.monotonic() - self._checked_at < CHECK_INTERVAL_S:
            return
        self._checked_at = time.monotonic()
        fp = self._source_fingerprint()
        if fp == self._fingerprint:
            return
        log.info("Kaynak dosyalar değişti, veri yeniden yükleniyor")
        try:
            self.reload()
        except Exception as e:  # noqa: BLE001
            self._fingerprint = fp  # aynı bozuk dosyayla sürekli denemeyi önle
            self.last_error = f"{type(e).__name__}: {e}"
            log.exception("Otomatik yeniden yükleme başarısız; önceki veri kullanılıyor")

    def status(self) -> dict:
        return {"loaded_at": self.loaded_at.isoformat() if self.loaded_at else None,
                "notes": self.notes, "available": self.available, "last_error": self.last_error, **self.stats}

    def get(self) -> MetricsEngine:
        if self.engine is None:
            self.reload()
        else:
            self.refresh_if_changed()
        return self.engine  # type: ignore[return-value]


store = DataStore()
