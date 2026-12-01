"""sources.yaml -> adaptör örnekleri -> kanonik tablolar."""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import datetime

import pandas as pd

from app.core.config import Settings, SourceSpec, SourcesConfig
from app.domain import schemas as S
from app.ingestion.base import DataSource
from app.ingestion.booking_evaluation_excel import BookingEvaluationExcelSource
from app.ingestion.tables import CsvTableSource, ExcelTableSource, RestApiSource

log = logging.getLogger(__name__)

REGISTRY: dict[str, type[DataSource]] = {}


def register(kind: str, cls: type[DataSource]) -> None:
    REGISTRY[kind] = cls


register("booking_evaluation_excel", BookingEvaluationExcelSource)
register("excel_table", ExcelTableSource)
register("csv_table", CsvTableSource)
register("rest_api", RestApiSource)


def build(spec: SourceSpec, settings: Settings) -> DataSource:
    if spec.kind not in REGISTRY:
        raise KeyError(f"Bilinmeyen kaynak türü: {spec.kind}. Kayıtlı: {list(REGISTRY)}")
    return REGISTRY[spec.kind](settings, **spec.params)


@dataclass
class RawData:
    bookings: pd.DataFrame
    employees: pd.DataFrame
    absences: pd.DataFrame
    holidays: pd.DataFrame
    loaded_at: datetime = field(default_factory=datetime.now)
    notes: list[str] = field(default_factory=list)
    # Hangi opsiyonel kaynak gerçekten yüklendi — arayüz, eksik kaynağa bağlı alanları buna göre gizler
    available: dict[str, bool] = field(default_factory=dict)


def _optional(spec: SourceSpec | None, settings: Settings, schema: S.TableSchema, notes: list[str]) -> pd.DataFrame:
    empty = pd.DataFrame(columns=list(schema.columns))
    if spec is None:
        return schema.conform(empty)
    try:
        return schema.conform(build(spec, settings).load())
    except FileNotFoundError as e:
        if not spec.optional:
            raise
        notes.append(f"{schema.name}: kaynak bulunamadı, boş kabul edildi ({e.filename or e})")
        return schema.conform(empty)


def load_all(cfg: SourcesConfig, settings: Settings) -> RawData:
    notes: list[str] = []
    bsrc = build(cfg.bookings, settings)
    bookings = S.BOOKINGS.conform(bsrc.load())

    employees = _optional(cfg.employees, settings, S.EMPLOYEES, notes)
    hr_loaded = not employees.empty
    if employees.empty:
        roster = bsrc.roster() if hasattr(bsrc, "roster") else bookings[["employee_id", "full_name", "company_code", "company_name"]].drop_duplicates("employee_id")
        employees = S.EMPLOYEES.conform(roster)
        notes.append("HR master yok: çalışan listesi PDKS dosyasından türetildi, departman = 'Tanımsız'")
    else:
        # HR'da olmayan ama okutması olan kişileri de ekle (veri kalitesi göstergesi)
        extra = bookings.loc[~bookings.employee_id.isin(employees.employee_id),
                             ["employee_id", "full_name", "company_code", "company_name"]].drop_duplicates("employee_id")
        if len(extra):
            notes.append(f"{len(extra)} kişinin okutması var ama HR master'da yok")
            employees = pd.concat([employees, S.EMPLOYEES.conform(extra)], ignore_index=True)

    for col in ("division", "department", "position", "title", "location"):
        employees[col] = employees[col].fillna(S.UNDEFINED).replace("", S.UNDEFINED)

    absences = _optional(cfg.absences, settings, S.ABSENCES, notes)
    holidays = _optional(cfg.holidays, settings, S.HOLIDAYS, notes)
    holidays["fraction"] = pd.to_numeric(holidays["fraction"], errors="coerce").fillna(1.0)

    for n in notes:
        log.info(n)
    available = {"hr": hr_loaded, "absences": not absences.empty}
    return RawData(bookings, employees, absences, holidays, notes=notes, available=available)
