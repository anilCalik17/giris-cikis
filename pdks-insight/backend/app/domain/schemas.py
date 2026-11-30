"""Kanonik veri sözleşmeleri.

Her kaynak adaptörü (Excel, API, DB...) çıktısını bu şemalara uydurmak zorundadır.
Hesaplama katmanı yalnızca bu kolon adlarını bilir; kaynağın formatını bilmez.
"""
from __future__ import annotations

from dataclasses import dataclass

import pandas as pd


@dataclass(frozen=True)
class TableSchema:
    name: str
    required: tuple[str, ...]
    optional: tuple[str, ...] = ()
    dtypes: dict | None = None

    @property
    def columns(self) -> tuple[str, ...]:
        return self.required + self.optional

    def conform(self, df: pd.DataFrame) -> pd.DataFrame:
        """Eksik zorunlu kolon varsa hata verir, opsiyonelleri NA ile ekler, tipleri normalize eder."""
        missing = [c for c in self.required if c not in df.columns]
        if missing:
            raise ValueError(f"[{self.name}] zorunlu kolon(lar) eksik: {missing}")
        out = df.copy()
        for c in self.optional:
            if c not in out.columns:
                out[c] = pd.NA
        for col, kind in (self.dtypes or {}).items():
            if col not in out.columns:
                continue
            if kind == "str":
                out[col] = out[col].astype("string").str.strip()
            elif kind == "date":
                out[col] = pd.to_datetime(out[col], errors="coerce", dayfirst=False).dt.normalize()
        return out[list(self.columns)]


# Tek bir kart okutma çifti (in/out). Saatler gece yarısından itibaren dakika (Int64).
# Biri eksik olabilir (eksik okutma). Gece yarısını geçen çıkışta out_minute > 1440 olabilir.
BOOKINGS = TableSchema(
    name="bookings",
    required=("employee_id", "date", "in_minute", "out_minute"),
    optional=("full_name", "company_code", "company_name", "source_day_minutes", "source_file"),
    dtypes={"employee_id": "str", "date": "date", "full_name": "str",
            "company_code": "str", "company_name": "str"},
)

# HR master — departman/kişi bazlı kırılımların kaynağı.
EMPLOYEES = TableSchema(
    name="employees",
    required=("employee_id", "full_name"),
    optional=("company_code", "company_name", "location", "division", "department",
              "position", "title", "hire_date", "exit_date",
              "late_after", "early_before", "overtime_after"),
    dtypes={"employee_id": "str", "full_name": "str", "company_code": "str",
            "company_name": "str", "location": "str", "division": "str",
            "department": "str", "position": "str", "title": "str",
            "hire_date": "date", "exit_date": "date"},
)

# İzin / uzaktan / seyahat — kişi-gün bazında.
ABSENCES = TableSchema(
    name="absences",
    required=("employee_id", "date", "absence_type"),
    optional=("category",),
    dtypes={"employee_id": "str", "date": "date", "absence_type": "str"},
)

HOLIDAYS = TableSchema(
    name="holidays",
    required=("date", "name"),
    optional=("fraction",),
    dtypes={"date": "date", "name": "str"},
)

UNDEFINED = "Tanımsız"
