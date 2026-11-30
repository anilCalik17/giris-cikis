"""KPI motoru — Power BI DAX ölçülerinin Python karşılığı (düzeltilmiş tanımlarla).

DAX eşlemesi (bkz. docs/FORMULA_VALIDATION.md):
    Toplam_Calisan_Sayisi          -> headcount
    Date_Diff_Calisma              -> working_days
    Ofise_Gelen_Personel_Sayisi    -> metrics.office
    Uzaktan_Calisan_Sayisi         -> metrics.remote
    İzinli_Calisan_Sayisi          -> metrics.leave
    Seyahat_Eden_Sayisi            -> metrics.travel
    Kaydı_Olmayan(Card)            -> metrics.no_record   (küme mantığı, negatif olamaz)
    Gec_Giris_Yapan_Personel_Sayisi-> metrics.late
    Erken_Cikis_Yapan_Personel     -> metrics.early
    Mesaiye_Kalan_Personel_Sayısı  -> metrics.overtime
    Gece_Calisanlar                -> metrics.night
    Work_Hour_All                  -> work_hours
    *(Tatil) ölçüleri              -> offday
    average_giris/cikis/sure/...   -> times
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date
from typing import Literal

import numpy as np
import pandas as pd

from app.core.config import Rules

Mode = Literal["total", "average"]
GroupBy = Literal["company", "division", "department", "employee", "weekday", "position", "title", "location"]

WORKDAY_COUNTS = ["office", "remote", "travel", "leave", "no_record"]
PRESENCE_FLAGS = ["late", "early", "overtime", "night", "missing_swipe"]
GROUP_COLUMNS: dict[str, list[str]] = {
    "company": ["company_code", "company_name"],
    "division": ["division"],
    "department": ["division", "department"],
    "employee": ["employee_id", "full_name", "company_name", "division", "department", "position", "title"],
    "weekday": ["weekday"],
    "position": ["position"],
    "title": ["title"],
    "location": ["location"],
}
WEEKDAYS_TR = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"]


def tr_lower(s: pd.Series | str):
    tbl = str.maketrans({"İ": "i", "I": "ı"})
    if isinstance(s, str):
        return s.translate(tbl).lower()
    return s.astype(str).str.translate(tbl).str.lower()


def fmt_hhmm(minutes) -> str | None:
    if minutes is None or pd.isna(minutes):
        return None
    m = int(round(float(minutes)))
    return f"{m // 60:02d}:{m % 60:02d}"


@dataclass
class Filters:
    start: date | None = None
    end: date | None = None
    company: list[str] = field(default_factory=list)
    division: list[str] = field(default_factory=list)
    department: list[str] = field(default_factory=list)
    position: list[str] = field(default_factory=list)
    employee: list[str] = field(default_factory=list)
    q: str | None = None


class MetricsEngine:
    def __init__(self, fact: pd.DataFrame, calendar: pd.DataFrame, bookings: pd.DataFrame, rules: Rules):
        self.fact = fact
        self.cal = calendar
        self.bookings = bookings
        self.rules = rules
        self._name_lc = tr_lower(fact["full_name"])

    # ------------------------------------------------------------------ #
    # Dilimleme
    # ------------------------------------------------------------------ #
    def bounds(self) -> tuple[date, date]:
        """Verinin bulunduğu son tarih — kayıt yokken gelecek günler 'Kaydı Olmayan' sayılmasın."""
        data_dates = self.fact.loc[self.fact["present"] | self.fact["status"].isin(["remote", "leave", "travel"]), "date"]
        return self.cal["date"].min().date(), data_dates.max().date()

    def _slice(self, f: Filters) -> tuple[pd.DataFrame, pd.DataFrame]:
        lo, hi = self.bounds()
        start = pd.Timestamp(f.start or lo)
        end = pd.Timestamp(min(f.end, hi) if f.end else hi)
        m = (self.fact["date"] >= start) & (self.fact["date"] <= end)
        for col in ("division", "department", "position"):
            vals = getattr(f, col)
            if vals:
                m &= self.fact[col].isin(vals)
        if f.company:
            m &= self.fact["company_code"].isin(f.company) | self.fact["company_name"].isin(f.company)
        if f.employee:
            m &= self.fact["employee_id"].isin(f.employee)
        if f.q:
            q = tr_lower(f.q.strip())
            m &= self._name_lc.str.contains(q, regex=False) | self.fact["employee_id"].str.contains(q, regex=False)
        cal = self.cal[(self.cal["date"] >= start) & (self.cal["date"] <= end)]
        return self.fact[m], cal

    # ------------------------------------------------------------------ #
    # Toplulaştırma çekirdeği
    # ------------------------------------------------------------------ #
    def _aggregate(self, df: pd.DataFrame, keys: list[str] | None) -> pd.DataFrame:
        df = df[df["is_active"]].copy()
        df["weekday"] = df["date"].dt.weekday
        wd = df["is_workday"]
        pres = df["present"]
        cols = {
            "capacity": wd,
            **{s: wd & (df["status"] == s) for s in WORKDAY_COUNTS},
            **{fl: wd & df[fl].fillna(False).astype(bool) for fl in PRESENCE_FLAGS},
            "off_capacity": ~wd,
            "off_office": ~wd & pres,
            "off_remote": ~wd & df["remote"],
            "off_leave": ~wd & df["leave"],
            "off_travel": ~wd & df["travel"],
        }
        for b in self.rules.work_hour_buckets:
            cols[f"bucket_{b.key}"] = wd & (df["hour_bucket"] == b.key)
            cols[f"span_bucket_{b.key}"] = wd & (df["hour_bucket_span"] == b.key)
        flags = pd.DataFrame({k: v.astype(int) for k, v in cols.items()})
        on_office = wd & pres
        for c in ("first_in", "last_out", "net_minutes", "span_minutes", "break_minutes"):
            flags[f"sum_{c}"] = df[c].where(on_office).astype(float).fillna(0)
            flags[f"n_{c}"] = df[c].where(on_office).notna().astype(int)
        flags["emp_key"] = df["employee_id"]
        if keys:
            for k in keys:
                flags[k] = df[k]
            g = flags.groupby(keys, dropna=False)
        else:
            flags["_all"] = 1
            g = flags.groupby("_all")
        out = g.sum(numeric_only=True)
        out["employees"] = g["emp_key"].nunique()
        out["employees_seen"] = flags[on_office.values].groupby(keys or "_all")["emp_key"].nunique().reindex(out.index).fillna(0)
        for c in ("first_in", "last_out", "net_minutes", "span_minutes", "break_minutes"):
            out[f"avg_{c}"] = out[f"sum_{c}"] / out[f"n_{c}"].replace(0, np.nan)
        return out.reset_index()

    def _shape(self, row: pd.Series, working_days: int, off_days: int, mode: Mode) -> dict:
        cap = row["capacity"]
        headcount = cap / working_days if working_days else 0
        off_cap = row["off_capacity"]

        def metric(total, denom, per_days, present=None):
            avg = total / per_days if per_days else 0
            d = {
                "total": int(total),
                "average": round(avg, 1),
                "value": int(total) if mode == "total" else int(round(avg)),
                "pct": round(total / denom, 4) if denom else 0.0,
            }
            if present is not None:
                d["pct_of_present"] = round(total / present, 4) if present else 0.0
            return d

        office = row["office"]
        metrics = {s: metric(row[s], cap, working_days) for s in WORKDAY_COUNTS}
        for fl in PRESENCE_FLAGS:
            metrics[fl] = metric(row[fl], cap, working_days, present=office)
        buckets = [
            {"key": b.key, "label": b.label, **metric(row[f"bucket_{b.key}"], cap, working_days, present=office)}
            for b in self.rules.work_hour_buckets
        ]
        buckets_span = [
            {"key": b.key, "label": b.label, **metric(row[f"span_bucket_{b.key}"], cap, working_days, present=office)}
            for b in self.rules.work_hour_buckets
        ]
        offday = {
            "headcount": round(off_cap / off_days) if off_days else 0,
            **{k: metric(row[f"off_{k}"], off_cap, off_days) for k in ("office", "remote", "leave", "travel")},
        }
        return {
            "employees": int(row["employees"]),
            "employees_seen": int(row["employees_seen"]),
            "headcount": round(headcount, 1),
            "capacity": int(cap),
            "metrics": metrics,
            "work_hours": buckets,            # net süre (giriş-çıkış çiftleri)
            "work_hours_span": buckets_span,  # ofiste bulunma (ilk giriş -> son çıkış)
            "offday": offday,
            "times": {
                "avg_first_in": fmt_hhmm(row["avg_first_in"]),
                "avg_last_out": fmt_hhmm(row["avg_last_out"]),
                "avg_net": fmt_hhmm(row["avg_net_minutes"]),
                "avg_span": fmt_hhmm(row["avg_span_minutes"]),
                "avg_break": fmt_hhmm(row["avg_break_minutes"]),
                "avg_net_minutes": None if pd.isna(row["avg_net_minutes"]) else round(row["avg_net_minutes"], 1),
                "avg_span_minutes": None if pd.isna(row["avg_span_minutes"]) else round(row["avg_span_minutes"], 1),
            },
        }

    @staticmethod
    def _period(cal: pd.DataFrame) -> dict:
        return {
            "start": cal["date"].min().date().isoformat() if len(cal) else None,
            "end": cal["date"].max().date().isoformat() if len(cal) else None,
            "calendar_days": int(len(cal)),
            "working_days": int(cal["is_workday"].sum()),
            "off_days": int((~cal["is_workday"]).sum()),
            "holidays": [
                {"date": d.date().isoformat(), "name": n}
                for d, n in cal.loc[cal["holiday_name"].notna(), ["date", "holiday_name"]].itertuples(index=False)
            ],
        }

    # ------------------------------------------------------------------ #
    # Genel API
    # ------------------------------------------------------------------ #
    def summary(self, f: Filters, mode: Mode = "average") -> dict:
        df, cal = self._slice(f)
        period = self._period(cal)
        if df.empty:
            return {"period": period, "mode": mode, "empty": True}
        row = self._aggregate(df, None).iloc[0]
        body = self._shape(row, period["working_days"], period["off_days"], mode)
        never = df[df["is_active"]].groupby("employee_id")["present"].any()
        body["quality"] = {
            "missing_swipe_days": body["metrics"]["missing_swipe"]["total"],
            "missing_swipe_pct_of_present": body["metrics"]["missing_swipe"].get("pct_of_present", 0),
            "employees_never_seen": int((~never).sum()),
        }
        return {"period": period, "mode": mode, **body}

    def breakdown(self, f: Filters, by: GroupBy, mode: Mode = "average") -> dict:
        df, cal = self._slice(f)
        period = self._period(cal)
        keys = GROUP_COLUMNS[by]
        rows = []
        if not df.empty:
            agg = self._aggregate(df, keys)
            for _, r in agg.iterrows():
                item = {k: (r[k] if not isinstance(r[k], (np.integer,)) else int(r[k])) for k in keys}
                if by == "weekday":
                    item["label"] = WEEKDAYS_TR[int(r["weekday"])]
                item.update(self._shape(r, period["working_days"], period["off_days"], mode))
                rows.append(item)
        return {"period": period, "mode": mode, "by": by, "rows": rows}

    def trend(self, f: Filters) -> dict:
        df, cal = self._slice(f)
        df = df[df["is_active"]]
        g = df.groupby("date")
        out = pd.DataFrame({
            "active": g.size(),
            **{s: g["status"].apply(lambda x, s=s: int((x == s).sum())) for s in WORKDAY_COUNTS},
            **{fl: g[fl].apply(lambda x: int(x.fillna(False).astype(bool).sum())) for fl in ("late", "early", "overtime", "night")},
            "present": g["present"].sum(),
            **{f"bucket_{b.key}": g["hour_bucket"].apply(lambda x, k=b.key: int((x == k).sum())) for b in self.rules.work_hour_buckets},
            **{f"span_bucket_{b.key}": g["hour_bucket_span"].apply(lambda x, k=b.key: int((x == k).sum())) for b in self.rules.work_hour_buckets},
        }).reindex(cal["date"]).fillna(0)
        out = out.join(cal.set_index("date")[["is_workday", "holiday_name"]])
        out["office_rate"] = np.where(out["is_workday"] & (out["active"] > 0), out["office"] / out["active"].replace(0, np.nan), np.nan)
        out["late_rate"] = np.where(out["present"] > 0, out["late"] / out["present"].replace(0, np.nan), np.nan)
        out = out.reset_index()
        out["date"] = out["date"].dt.date.astype(str)
        out = out.astype(object).where(pd.notna(out), None)
        return {"rows": out.to_dict(orient="records"),
                "buckets": [b.model_dump() for b in self.rules.work_hour_buckets]}

    def employee_detail(self, employee_id: str, f: Filters) -> dict | None:
        f2 = Filters(start=f.start, end=f.end, employee=[employee_id])
        df, cal = self._slice(f2)
        if df.empty:
            return None
        period = self._period(cal)
        prof_cols = ["employee_id", "full_name", "company_name", "location", "division", "department", "position", "title"]
        profile = df.iloc[0][prof_cols].to_dict()
        row = self._aggregate(df, None).iloc[0]
        stats = self._shape(row, period["working_days"], period["off_days"], "total")

        b = self.bookings[(self.bookings["employee_id"] == employee_id)
                          & (self.bookings["date"] >= cal["date"].min()) & (self.bookings["date"] <= cal["date"].max())]
        pairs = {d.date().isoformat(): [{"in": fmt_hhmm(i), "out": fmt_hhmm(o)} for i, o in zip(g["in_minute"], g["out_minute"])]
                 for d, g in b.groupby("date")}
        days = []
        for r in df.sort_values("date").itertuples(index=False):
            d = r.date.date().isoformat()
            days.append({
                "date": d, "weekday": WEEKDAYS_TR[r.date.weekday()], "is_workday": bool(r.is_workday),
                "holiday": None if pd.isna(r.holiday_name) else r.holiday_name,
                "shift": None if pd.isna(r.shift_label) else r.shift_label,
                "status": r.status, "absence_types": None if pd.isna(r.absence_types) else r.absence_types,
                "first_in": fmt_hhmm(r.first_in), "last_out": fmt_hhmm(r.last_out),
                "net": fmt_hhmm(r.net_minutes), "span": fmt_hhmm(r.span_minutes), "break": fmt_hhmm(r.break_minutes),
                "late": bool(r.late), "early": bool(r.early), "overtime": bool(r.overtime), "night": bool(r.night),
                "missing_swipe": bool(r.missing_swipe) if not pd.isna(r.missing_swipe) else False,
                "pairs": pairs.get(d, []),
            })
        return {"period": period, "profile": profile, "stats": stats, "days": days}

    def filter_options(self) -> dict:
        e = self.fact.drop_duplicates("employee_id")
        lo, hi = self.bounds()

        def opts(col):
            return sorted(v for v in e[col].dropna().unique())

        comp = e[["company_code", "company_name"]].drop_duplicates().sort_values("company_name")
        return {
            "date_min": lo.isoformat(), "date_max": hi.isoformat(),
            "companies": [{"code": c, "name": n} for c, n in comp.itertuples(index=False)],
            "divisions": opts("division"),
            "departments": [{"division": dv, "department": dp} for dv, dp in
                            e[["division", "department"]].drop_duplicates().sort_values(["division", "department"]).itertuples(index=False)],
            "positions": opts("position"),
            "employees": [{"id": i, "name": n, "department": d} for i, n, d in
                          e[["employee_id", "full_name", "department"]].sort_values("full_name").itertuples(index=False)],
        }
