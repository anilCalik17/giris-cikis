"""HR master sonradan klasöre bırakıldığında kod değişikliği / yeniden başlatma olmadan devreye girmeli."""
from pathlib import Path

import pandas as pd

from app.core.config import Settings
from app.store import DataStore

HDR = ["Department", "Employee number", "First name", "Name", "ID card number", "ID card label",
       "Date", "Wd", "From", "To", "Time", "Day"]


def _write_bookings(path: Path) -> None:
    rows = [HDR,
            ["2000 - DEMO A.Ş.", "100", "Ali", "Yılmaz", None, None, "01/05/2026", "Mon", "08:50", "17:30", "08:40", "08:40"],
            [None, None, None, None, None, None, "01/06/2026", "Tue", "09:20", "18:00", "08:40", "08:40"],
            [None] * 10 + ["Total", None]]
    pd.DataFrame(rows).to_excel(path, header=False, index=False)


def _store(tmp_path: Path) -> DataStore:
    (tmp_path / "raw").mkdir()
    _write_bookings(tmp_path / "raw" / "ocak.xlsx")
    (tmp_path / "sources.yaml").write_text(f"""
bookings:
  kind: booking_evaluation_excel
  params: {{path: "{tmp_path}/raw/*.xlsx"}}
employees:
  kind: excel_table
  optional: true
  params:
    path: "{tmp_path}/hr.xlsx"
    column_map: {{Sicil: employee_id, Ad Soyad: full_name, Bölüm: department, Matris: division}}
""", encoding="utf-8")
    return DataStore(Settings(sources_file=tmp_path / "sources.yaml", project_root=tmp_path))


def test_hr_availability_and_auto_reload(tmp_path):
    store = _store(tmp_path)
    store.reload()
    assert store.status()["available"] == {"hr": False, "absences": False}

    pd.DataFrame([{"Sicil": "100", "Ad Soyad": "Ali Yılmaz", "Bölüm": "Muhasebe", "Matris": "Finans"}]) \
        .to_excel(tmp_path / "hr.xlsx", index=False)
    store._checked_at = 0  # kontrol aralığını beklemeden
    store.get()

    assert store.status()["available"]["hr"] is True
    assert store.get().filter_options()["divisions"] == ["Finans"]


def test_broken_file_keeps_previous_data(tmp_path):
    store = _store(tmp_path)
    store.reload()
    loaded = store.loaded_at
    (tmp_path / "hr.xlsx").write_bytes(b"yarim kopyalanmis dosya")
    store._checked_at = 0
    store.get()

    assert store.loaded_at == loaded
    assert store.status()["last_error"]
    assert store.status()["available"]["hr"] is False


def test_office_lock_file_is_ignored(tmp_path):
    """Bir rapor Excel'de açıkken oluşan ~$ kilit dosyası yüklemeyi bozmamalı."""
    store = _store(tmp_path)
    (tmp_path / "raw" / "~$ocak.xlsx").write_bytes(b"\x00kilit")
    store.reload()
    assert store.status()["files"] == ["ocak.xlsx"]
