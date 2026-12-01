"""PDKS "Booking evaluation for person" Excel raporu ayrıştırıcısı.

Rapor yapısı (girintili / hiyerarşik):
    Department | Employee number | First name | Name | ID card number | ID card label |
    Date | Wd | From | To | Time | Day
- Çalışan bilgisi yalnızca çalışanın ilk satırında yazılıdır.
- Tarih yalnızca günün ilk satırında yazılıdır.
- Her satır bir giriş-çıkış çiftidir; From veya To boş olabilir (eksik okutma).
- "Day" günün son satırında, sistemin hesapladığı net süredir (yalnızca eşleşmiş çiftler).
- "Total" satırı çalışan toplamı, "Sum total" rapor toplamıdır.
Bu sınıf raporu satır satır gezerek düz (long) tabloya çevirir.
"""
from __future__ import annotations

import glob
import logging
import re
from pathlib import Path

import pandas as pd

from app.ingestion.base import DataSource

log = logging.getLogger(__name__)

HEADER_MARKERS = ("Department", "Employee number")
CANON = ["dept", "emp", "first", "last", "card", "label", "date", "wd", "frm", "to", "time", "day"]
_HHMM = re.compile(r"^\s*(\d{1,6}):(\d{2})\s*$")
_DEPT = re.compile(r"^\s*\S+\s+-\s+\S")  # "2000 - ÇALIK HOLDİNG A.Ş."


def hhmm_to_minutes(v) -> int | None:
    if v is None or (isinstance(v, float) and pd.isna(v)) or v is pd.NA:
        return None
    if hasattr(v, "hour"):  # datetime.time / Timestamp
        return v.hour * 60 + v.minute
    m = _HHMM.match(str(v))
    return int(m.group(1)) * 60 + int(m.group(2)) if m else None


def source_files(pattern: str) -> list[str]:
    """Glob eşleşmeleri; Office kilit dosyaları (~$ad.xlsx — dosya Excel'de açıkken oluşur) ve gizli dosyalar hariç."""
    return sorted(f for f in glob.glob(pattern) if not Path(f).name.startswith(("~$", ".")))


def _blank(v) -> bool:
    return v is None or (isinstance(v, float) and pd.isna(v)) or (isinstance(v, str) and not v.strip())


class BookingEvaluationExcelSource(DataSource):
    """params: path (glob destekler), sheet (opsiyonel, varsayılan ilk sayfa)."""

    def load(self) -> pd.DataFrame:
        pattern = str(self.settings.resolve(self.params["path"]))
        files = source_files(pattern)
        if not files:
            raise FileNotFoundError(f"PDKS dosyası bulunamadı: {pattern}")
        frames = [self.parse_file(Path(f), self.params.get("sheet", 0)) for f in files]
        df = pd.concat(frames, ignore_index=True)
        # Aynı ay iki kez yüklenirse çift sayımı önle
        before = len(df)
        df = df.drop_duplicates(subset=["employee_id", "date", "in_minute", "out_minute", "pair_seq"])
        if len(df) < before:
            log.warning("Tekrarlanan %s okutma satırı atıldı", before - len(df))
        return df.drop(columns=["pair_seq"])

    def roster(self) -> pd.DataFrame:
        """HR master yokken çalışan listesi olarak kullanılır (okutması olmayanlar dahil)."""
        files = source_files(str(self.settings.resolve(self.params["path"])))
        return pd.concat([self.parse_roster(Path(f), self.params.get("sheet", 0)) for f in files]) \
            .drop_duplicates("employee_id", keep="last")

    # ------------------------------------------------------------------ #
    @staticmethod
    def parse_file(path: Path, sheet=0) -> pd.DataFrame:
        raw = pd.read_excel(path, sheet_name=sheet, header=None, dtype=object)
        header_idx = next(
            (i for i, row in raw.iterrows() if all(m in row.astype(str).tolist() for m in HEADER_MARKERS)),
            None,
        )
        if header_idx is None:
            raise ValueError(f"{path.name}: başlık satırı bulunamadı ({HEADER_MARKERS})")
        body = raw.iloc[header_idx + 1:, :12].copy()
        body.columns = CANON

        rows: list[dict] = []
        emp: dict | None = None
        cur_date = None
        seq = 0
        for r in body.itertuples(index=False):
            if not _blank(r.emp) and not _blank(r.dept) and _DEPT.match(str(r.dept)):
                code, _, cname = str(r.dept).partition(" - ")
                emp = {
                    "employee_id": str(r.emp).strip().split(".")[0],
                    "full_name": f"{str(r.first or '').strip()} {str(r.last or '').strip()}".strip(),
                    "company_code": code.strip(),
                    "company_name": (cname or code).strip(),
                }
                cur_date = None
            if emp is None:
                continue
            if str(r.time).strip() in ("Total", "Sum total"):
                cur_date = None
                continue
            if not _blank(r.date):
                d = pd.to_datetime(r.date, format="%m/%d/%Y", errors="coerce")
                cur_date = d if not pd.isna(d) else pd.to_datetime(r.date, errors="coerce")
            in_m, out_m = hhmm_to_minutes(r.frm), hhmm_to_minutes(r.to)
            if cur_date is None or (in_m is None and out_m is None):
                continue
            if in_m is not None and out_m is not None and out_m < in_m:
                out_m += 24 * 60  # gece yarısını geçen çift
            seq += 1
            rows.append({
                **emp,
                "date": cur_date,
                "in_minute": in_m,
                "out_minute": out_m,
                "source_day_minutes": hhmm_to_minutes(r.day),
                "source_file": path.name,
                "pair_seq": seq,
            })

        df = pd.DataFrame(rows)
        for c in ("in_minute", "out_minute", "source_day_minutes"):
            df[c] = df[c].astype("Int64")
        # pair_seq dosya içinde tekil; dosyalar arası dedupe için gün içi sıraya çevir
        df["pair_seq"] = df.groupby(["employee_id", "date"]).cumcount()
        log.info("%s: %s okutma çifti, %s çalışan", path.name, len(df), df["employee_id"].nunique())
        return df

    @staticmethod
    def parse_roster(path: Path, sheet=0) -> pd.DataFrame:
        """Rapordaki tüm çalışanlar (hiç okutması olmayanlar dahil)."""
        raw = pd.read_excel(path, sheet_name=sheet, header=None, dtype=object)
        out = []
        for row in raw.itertuples(index=False):
            dept, emp = row[0], row[1]
            if _blank(emp) or _blank(dept) or not _DEPT.match(str(dept)):
                continue
            code, _, cname = str(dept).partition(" - ")
            out.append({
                "employee_id": str(emp).strip().split(".")[0],
                "full_name": f"{str(row[2] or '').strip()} {str(row[3] or '').strip()}".strip(),
                "company_code": code.strip(),
                "company_name": (cname or code).strip(),
            })
        return pd.DataFrame(out).drop_duplicates("employee_id")
