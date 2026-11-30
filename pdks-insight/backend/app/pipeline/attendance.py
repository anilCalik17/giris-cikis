"""Ham okutmalardan kişi-gün olgu tablosu (fact_person_day) üretimi.

Tüm KPI'lar tek bir tablodan türetilir: her (çalışan, takvim günü) için bir satır.
Bu, Power BI modelindeki Merged + İzin_Günleri + Fact__Seyahat + HR_Raporu + Dim(Date)
birleşiminin düzleştirilmiş karşılığıdır ve "Kaydı Olmayan" hesabını çıkarma yerine
küme mantığıyla (anti-join) yapmayı mümkün kılar.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from app.core.config import Rules
from app.domain.schemas import UNDEFINED

DAY = 24 * 60


def to_min(t) -> int:
    return t.hour * 60 + t.minute


# --------------------------------------------------------------------------- #
# Takvim
# --------------------------------------------------------------------------- #
def build_calendar(start: pd.Timestamp, end: pd.Timestamp, holidays: pd.DataFrame, rules: Rules) -> pd.DataFrame:
    cal = pd.DataFrame({"date": pd.date_range(start, end, freq="D")})
    cal["weekday"] = cal["date"].dt.weekday
    cal["is_weekend"] = cal["weekday"].isin(rules.calendar.weekend_days)
    h = holidays.drop_duplicates("date").set_index("date")
    cal["holiday_name"] = cal["date"].map(h["name"]) if len(h) else pd.NA
    cal["holiday_fraction"] = cal["date"].map(h["fraction"]).fillna(0.0) if len(h) else 0.0
    full_holiday = cal["holiday_fraction"] >= 1
    half_holiday = (cal["holiday_fraction"] > 0) & ~full_holiday
    cal["is_workday"] = ~cal["is_weekend"] & ~full_holiday
    if not rules.calendar.half_day_holiday_is_workday:
        cal.loc[half_holiday, "is_workday"] = False
    return cal


# --------------------------------------------------------------------------- #
# Günlük okutma özeti
# --------------------------------------------------------------------------- #
def build_daily_presence(bookings: pd.DataFrame) -> pd.DataFrame:
    b = bookings.copy()
    b["paired"] = b["in_minute"].notna() & b["out_minute"].notna()
    b["pair_minutes"] = (b["out_minute"] - b["in_minute"]).where(b["paired"])
    g = b.groupby(["employee_id", "date"], sort=False)
    daily = g.agg(
        first_in=("in_minute", "min"),
        last_out=("out_minute", "max"),
        first_seen_out=("out_minute", "min"),
        last_seen_in=("in_minute", "max"),
        net_minutes=("pair_minutes", "sum"),
        pairs=("paired", "sum"),
        bookings=("paired", "size"),
        source_day_minutes=("source_day_minutes", lambda s: s.dropna().iloc[-1] if s.notna().any() else pd.NA),
    ).reset_index()
    daily["unpaired"] = daily["bookings"] - daily["pairs"]
    daily["missing_swipe"] = daily["unpaired"] > 0
    # Ofiste bulunma süresi: ilk giriş -> son çıkış
    valid_span = daily["first_in"].notna() & daily["last_out"].notna() & (daily["last_out"] > daily["first_in"])
    daily["span_minutes"] = (daily["last_out"] - daily["first_in"]).where(valid_span)
    # Eksik okutmalı günlerde mola süresi güvenilmez (net süre eksik kalır) -> boş bırak
    daily["break_minutes"] = (daily["span_minutes"] - daily["net_minutes"]).where(valid_span & (daily["unpaired"] == 0))
    daily["net_minutes"] = daily["net_minutes"].astype("Float64").where(daily["pairs"] > 0)
    return daily.drop(columns=["first_seen_out", "last_seen_in"])


# --------------------------------------------------------------------------- #
# Kişi-gün olgu tablosu
# --------------------------------------------------------------------------- #
STATUSES = ["office", "travel", "remote", "leave", "no_record", "off"]


def build_fact(raw, rules: Rules) -> tuple[pd.DataFrame, pd.DataFrame]:
    """(fact_person_day, calendar) döndürür."""
    bookings, employees, absences = raw.bookings, raw.employees, raw.absences
    dates = pd.concat([bookings["date"], absences["date"]]).dropna()
    start = dates.min().to_period("M").start_time
    end = dates.max().to_period("M").end_time.normalize()
    cal = build_calendar(start, end, raw.holidays, rules)

    emp = employees.drop_duplicates("employee_id", keep="last").copy()
    grid = emp[["employee_id", "hire_date", "exit_date"]].merge(cal[["date", "is_workday", "is_weekend", "holiday_name"]], how="cross")
    active = (grid["hire_date"].isna() | (grid["hire_date"] <= grid["date"])) & \
             (grid["exit_date"].isna() | (grid["exit_date"] >= grid["date"]))
    grid["is_active"] = active

    daily = build_daily_presence(bookings)
    fact = grid.merge(daily, on=["employee_id", "date"], how="left")
    fact["present"] = fact["bookings"].fillna(0) > 0

    # İzin / uzaktan / seyahat kategorileri
    ab = absences.copy()
    if len(ab):
        ab["category"] = ab["category"].fillna(ab["absence_type"].map(rules.absence_type_map)).fillna("leave")
        cats = ab.pivot_table(index=["employee_id", "date"], columns="category", values="absence_type",
                              aggfunc="first").reset_index()
        types = ab.groupby(["employee_id", "date"])["absence_type"].agg(lambda s: ", ".join(sorted(set(s)))).rename("absence_types")
        fact = fact.merge(cats, on=["employee_id", "date"], how="left").merge(types, on=["employee_id", "date"], how="left")
    for c in ("travel", "remote", "leave"):
        fact[c] = fact[c].notna() if c in fact.columns else False
    if "absence_types" not in fact.columns:
        fact["absence_types"] = pd.NA

    # Tek durum ataması (öncelik sırası kurallardan)
    flags = {"office": fact["present"], "travel": fact["travel"], "remote": fact["remote"], "leave": fact["leave"]}
    status = pd.Series(np.where(fact["is_workday"], "no_record", "off"), index=fact.index, dtype=object)
    for s in reversed(rules.status_precedence):
        status = status.mask(flags[s], s)
    fact["status"] = status

    # Eşikler (çalışan bazlı override destekli)
    th = rules.thresholds
    e = emp.set_index("employee_id")
    for col, default in (("late_after", th.late_after), ("early_before", th.early_before), ("overtime_after", th.overtime_after)):
        per_emp = e[col].dropna().map(lambda v: int(str(v).split(":")[0]) * 60 + int(str(v).split(":")[1]))
        fact[f"_{col}"] = fact["employee_id"].map(per_emp).fillna(to_min(default))

    p = fact["present"]
    fact["late"] = p & fact["first_in"].notna() & (fact["first_in"] > fact["_late_after"])
    fact["early"] = p & fact["last_out"].notna() & (fact["last_out"] < fact["_early_before"])
    fact["overtime"] = p & fact["last_out"].notna() & (fact["last_out"] > fact["_overtime_after"])
    ns, ne = to_min(th.night_start), to_min(th.night_end)
    fact["night"] = p & ((fact["first_in"].fillna(DAY) < ne) | (fact["last_out"].fillna(0) > ns))

    basis = "net_minutes" if rules.duration_basis == "net" else "span_minutes"
    fact["work_minutes"] = fact[basis]
    hours = fact["work_minutes"] / 60
    fact["hour_bucket"] = pd.NA
    for bkt in rules.work_hour_buckets:
        m = p & hours.notna() & (hours >= bkt.min) & (hours < bkt.max)
        fact.loc[m, "hour_bucket"] = bkt.key

    # Organizasyon boyutları
    dims = ["full_name", "company_code", "company_name", "location", "division", "department", "position", "title"]
    fact = fact.merge(emp[["employee_id", *dims]], on="employee_id", how="left")
    for d in dims:
        fact[d] = fact[d].fillna(UNDEFINED)
    fact = fact.drop(columns=[c for c in fact.columns if c.startswith("_")])
    return fact, cal
