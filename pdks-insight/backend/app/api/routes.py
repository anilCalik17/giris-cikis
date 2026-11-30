from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query

from app.metrics.engine import Filters, GroupBy, Mode
from app.store import store

router = APIRouter(prefix="/api")


def filters(
    start: date | None = None,
    end: date | None = None,
    company: list[str] = Query(default=[]),
    division: list[str] = Query(default=[]),
    department: list[str] = Query(default=[]),
    position: list[str] = Query(default=[]),
    employee: list[str] = Query(default=[]),
    q: str | None = None,
) -> Filters:
    return Filters(start, end, company, division, department, position, employee, q)


@router.get("/health")
def health():
    return {"ok": True, **store.status()}


@router.post("/admin/reload")
def reload():
    """Kaynak dosyalar güncellendiğinde (ör. zamanlanmış görev sonrası) veriyi yeniden yükler."""
    return store.reload()


@router.get("/rules")
def rules():
    """Aktif iş kuralları (eşikler, kovalar) — arayüzde açıklama olarak gösterilir."""
    r = store.get().rules
    th = r.thresholds
    return {
        "thresholds": {k: getattr(th, k).strftime("%H:%M") for k in th.model_fields},
        "shifts": [{"key": x.key, "label": x.label, "start": x.start.strftime("%H:%M"), "end": x.end.strftime("%H:%M"),
                    "early_before": x.early_before.strftime("%H:%M"), "overtime_after": x.overtime_after.strftime("%H:%M")} for x in r.shifts],
        "default_shift": r.default_shift,
        "work_hour_buckets": [b.model_dump() for b in r.work_hour_buckets],
        "status_precedence": r.status_precedence,
    }


@router.get("/filters")
def filter_options():
    return store.get().filter_options()


@router.get("/summary")
def summary(f: Filters = Depends(filters), mode: Mode = "average"):
    return store.get().summary(f, mode)


@router.get("/breakdown")
def breakdown(by: GroupBy, f: Filters = Depends(filters), mode: Mode = "average"):
    return store.get().breakdown(f, by, mode)


@router.get("/trend")
def trend(f: Filters = Depends(filters)):
    return store.get().trend(f)


@router.get("/employees/{employee_id}")
def employee(employee_id: str, f: Filters = Depends(filters)):
    res = store.get().employee_detail(employee_id, f)
    if res is None:
        raise HTTPException(404, "Çalışan bulunamadı")
    return res
