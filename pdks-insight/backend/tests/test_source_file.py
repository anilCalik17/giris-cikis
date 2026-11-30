"""Gerçek PDKS dosyası üzerinde ayrıştırıcı doğrulaması (dosya yoksa atlanır)."""
import glob

import pytest

from app.core.config import get_settings
from app.ingestion.booking_evaluation_excel import BookingEvaluationExcelSource
from app.pipeline.attendance import build_daily_presence
from scripts.validate_formulas import source_totals

FILES = sorted(glob.glob(str(get_settings().resolve("data/raw/*.xlsx"))))
pytestmark = pytest.mark.skipif(not FILES, reason="data/raw altında PDKS dosyası yok")


@pytest.mark.parametrize("path", FILES)
def test_daily_net_matches_source_day_column(path):
    from pathlib import Path
    b = BookingEvaluationExcelSource.parse_file(Path(path))
    d = build_daily_presence(b)
    d = d[d["source_day_minutes"].notna()]
    assert ((d["net_minutes"].fillna(0) - d["source_day_minutes"]).abs() == 0).all()


@pytest.mark.parametrize("path", FILES)
def test_employee_and_grand_totals(path):
    from pathlib import Path
    b = BookingEvaluationExcelSource.parse_file(Path(path))
    mine = (b["out_minute"] - b["in_minute"]).groupby(b["employee_id"]).sum()
    tot, grand = source_totals(path)
    for emp, minutes in tot.items():
        assert mine.get(emp, 0) == minutes, emp
    if grand is not None:
        assert int(mine.sum()) == grand
