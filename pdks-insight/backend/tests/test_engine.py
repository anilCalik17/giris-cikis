"""Sentetik verilerle iş kuralı testleri (kaynak dosyaya bağımlı değil)."""
import pandas as pd
import pytest

from app.core.config import load_rules
from app.domain import schemas as S
from app.ingestion.registry import RawData
from app.metrics.engine import Filters, MetricsEngine
from app.pipeline.attendance import build_fact


def _bk(emp, d, i, o):
    m = lambda t: None if t is None else int(t[:2]) * 60 + int(t[3:])
    return {"employee_id": emp, "date": pd.Timestamp(d), "in_minute": m(i), "out_minute": m(o)}


@pytest.fixture
def engine():
    rules = load_rules()
    bookings = S.BOOKINGS.conform(pd.DataFrame([
        _bk("A", "2026-02-02", "08:30", "12:00"), _bk("A", "2026-02-02", "13:00", "17:45"),   # Pzt normal
        _bk("A", "2026-02-03", "09:20", "18:45"),                                            # geç + mesai
        _bk("B", "2026-02-02", "08:50", "16:10"),                                            # erken çıkış
        _bk("B", "2026-02-03", "08:40", None),                                               # eksik okutma
        _bk("B", "2026-02-07", "10:00", "14:00"),                                            # Cumartesi
        _bk("C", "2026-02-02", "09:00", "17:00"),                                            # aynı gün seyahat de var
        _bk("D", "2026-02-09", "08:10", "17:45"),                                            # 08:00 düzeni: 18:00 öncesi -> mesai yok
        _bk("D", "2026-02-10", "08:10", "18:10"),                                            # 08:00 düzeni: mesai
        _bk("D", "2026-02-11", "08:30", "18:10"),                                            # 08:30 düzeni: 18:30 öncesi -> mesai yok
        _bk("D", "2026-02-12", "08:30", "18:40"),                                            # 08:30 düzeni: mesai
        _bk("D", "2026-02-13", "08:25", "17:40"),                                            # 08:00 düzeni, 17:40 -> erken değil
    ]))
    employees = S.EMPLOYEES.conform(pd.DataFrame([
        {"employee_id": "A", "full_name": "Ayşe", "department": "Finans", "division": "Mali İşler"},
        {"employee_id": "B", "full_name": "Burak", "department": "BT", "division": "Teknoloji"},
        {"employee_id": "C", "full_name": "Can", "department": "BT", "division": "Teknoloji",
         "exit_date": "2026-02-04"},
        {"employee_id": "D", "full_name": "Deniz", "department": "BT", "division": "Teknoloji"},
    ]))
    absences = S.ABSENCES.conform(pd.DataFrame([
        {"employee_id": "C", "date": "2026-02-02", "absence_type": "Görevli - Günlük"},
        {"employee_id": "D", "date": "2026-02-02", "absence_type": "Uzaktan Çalışma"},
        {"employee_id": "D", "date": "2026-02-03", "absence_type": "Yıllık İzin"},
    ]))
    holidays = S.HOLIDAYS.conform(pd.DataFrame(columns=["date", "name"]))
    holidays["fraction"] = 1.0
    raw = RawData(bookings, employees, absences, holidays)
    for c in ("division", "department", "position", "title", "location"):
        raw.employees[c] = raw.employees[c].fillna(S.UNDEFINED)
    fact, cal = build_fact(raw, rules)
    return MetricsEngine(fact, cal, bookings, rules)


G = Filters(start=pd.Timestamp("2026-02-09").date(), end=pd.Timestamp("2026-02-13").date())
F = Filters(start=pd.Timestamp("2026-02-02").date(), end=pd.Timestamp("2026-02-08").date())


def test_statuses_partition_capacity(engine):
    s = engine.summary(F, "total")
    m = s["metrics"]
    parts = sum(m[k]["total"] for k in ("office", "remote", "travel", "leave", "no_record"))
    assert parts == s["capacity"]
    assert all(m[k]["total"] >= 0 for k in m)


def test_capacity_respects_exit_date(engine):
    s = engine.summary(F, "total")
    # 5 iş günü: A,B,D tam (15) + C 2,3,4 Şubat (3)
    assert s["period"]["working_days"] == 5
    assert s["capacity"] == 18


def test_precedence_office_over_travel(engine):
    s = engine.summary(F, "total")
    assert s["metrics"]["travel"]["total"] == 0          # C ofiste görüldü -> ofis
    assert s["metrics"]["remote"]["total"] == 1
    assert s["metrics"]["leave"]["total"] == 1


def test_weekend_excluded_from_workday_kpis(engine):
    s = engine.summary(F, "total")
    assert s["metrics"]["office"]["total"] == 5         # A×2, B×2, C×1 (Cumartesi hariç)
    assert s["offday"]["office"]["total"] == 1


def test_flags(engine):
    m = engine.summary(F, "total")["metrics"]
    assert m["late"]["total"] == 1          # A 09:20
    assert m["overtime"]["total"] == 1      # A 18:45
    assert m["early"]["total"] == 2         # B 16:10 (08:00 düzeni, <17:00), C 17:00 (08:30 düzeni, <17:30); A 17:45 erken değil
    assert m["missing_swipe"]["total"] == 1


def test_department_breakdown_and_search(engine):
    rows = engine.breakdown(F, "department", "total")["rows"]
    assert {r["department"] for r in rows} == {"Finans", "BT"}
    emp = engine.breakdown(Filters(start=F.start, end=F.end, q="burak"), "employee", "total")["rows"]
    assert [r["employee_id"] for r in emp] == ["B"]


def test_employee_detail(engine):
    d = engine.employee_detail("A", F)
    first = d["days"][0]
    assert first["net"] == "08:15" and first["span"] == "09:15" and first["break"] == "01:00"


def test_shift_assignment_by_first_in(engine):
    days = {d["date"]: d for d in engine.employee_detail("D", G)["days"]}
    assert days["2026-02-09"]["shift"] == "08:00–17:30" and not days["2026-02-09"]["overtime"]
    assert days["2026-02-10"]["shift"] == "08:00–17:30" and days["2026-02-10"]["overtime"]
    assert days["2026-02-11"]["shift"] == "08:30–18:00" and not days["2026-02-11"]["overtime"]
    assert days["2026-02-12"]["shift"] == "08:30–18:00" and days["2026-02-12"]["overtime"]
    assert days["2026-02-13"]["shift"] == "08:00–17:30" and not days["2026-02-13"]["early"]


def test_early_depends_on_shift(engine):
    # Erken çıkış eşiği düzen bitişinden 30 dk önce: 08:00 düzeni 17:00, 08:30 düzeni 17:30.
    f = engine.fact
    row = f[(f["employee_id"] == "A") & (f["date"] == pd.Timestamp("2026-02-02"))].iloc[0]
    assert row["shift"] == "late" and bool(row["early"]) is False     # 08:30 giriş, 17:45 çıkış >= 17:30
    c = f[(f["employee_id"] == "C") & (f["date"] == pd.Timestamp("2026-02-02"))].iloc[0]
    assert c["shift"] == "late" and bool(c["early"]) is True   # 09:00 giriş, 17:00 çıkış < 17:30


def test_net_and_span_buckets_are_separate(engine):
    # A 02 Şubat: net 8:15 (8–11), ofiste 9:15 (8–11); B 02 Şubat: 7:20 hem net hem span (6–8)
    f = engine.fact
    a = f[(f["employee_id"] == "A") & (f["date"] == pd.Timestamp("2026-02-02"))].iloc[0]
    assert a["hour_bucket"] == "8_11" and a["hour_bucket_span"] == "8_11"
    s = engine.summary(F, "total")
    assert "work_hours_span" in s and len(s["work_hours_span"]) == len(s["work_hours"])
    assert s["times"]["avg_span_minutes"] is not None
