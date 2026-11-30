"""Formül doğrulama raporu.

1) Ayrıştırıcıyı PDKS'nin kendi hesaplarıyla karşılaştırır (Day / Total / Sum total).
2) Power BI DAX ölçülerini "yazıldığı gibi" taklit eder ve uygulamanın düzeltilmiş
   tanımlarıyla farkı sayısal olarak gösterir.
3) Eşik duyarlılığı: Geç giriş / erken çıkış / mesai eşiklerinin oranlara etkisi.

Kullanım (backend/ klasöründen):
    python -m scripts.validate_formulas            # stdout
    python -m scripts.validate_formulas --write    # docs/FORMULA_VALIDATION_RESULTS.md
"""
from __future__ import annotations

import argparse
import glob
from datetime import datetime

import pandas as pd

from app.core.config import get_settings, load_rules, load_sources
from app.ingestion.booking_evaluation_excel import hhmm_to_minutes
from app.ingestion.registry import load_all
from app.metrics.engine import Filters, MetricsEngine
from app.pipeline.attendance import build_fact, to_min


def source_totals(path: str) -> tuple[dict[str, int], int | None]:
    raw = pd.read_excel(path, header=None, dtype=object)
    tot, cur, grand = {}, None, None
    for r in raw.itertuples(index=False):
        if pd.notna(r[0]) and pd.notna(r[1]) and " - " in str(r[0]):
            cur = str(r[1]).split(".")[0]
        if str(r[10]) == "Total":
            tot[cur] = hhmm_to_minutes(r[11])
        if str(r[10]) == "Sum total":
            grand = hhmm_to_minutes(r[11])
    return tot, grand


def pct(a, b):
    return f"{a / b:.1%}" if b else "-"


def main(write: bool) -> str:
    s = get_settings()
    rules = load_rules()
    cfg = load_sources()
    raw = load_all(cfg, s)
    fact, cal = build_fact(raw, rules)
    eng = MetricsEngine(fact, cal, raw.bookings, rules)
    L: list[str] = [f"# Formül Doğrulama Sonuçları\n\n_Üretildi: {datetime.now():%Y-%m-%d %H:%M} — `python -m scripts.validate_formulas --write`_\n"]

    # ---------------------------------------------------------------- 1
    L.append("## 1. Ayrıştırıcı ↔ PDKS sistem hesapları\n")
    L.append("| Kontrol | Kapsam | Uyuşmayan | Sonuç |\n|---|---|---|---|")
    present = fact[fact["present"]]
    cmp = present[present["source_day_minutes"].notna()]
    bad = (cmp["net_minutes"].fillna(0) - cmp["source_day_minutes"]).abs() > 0
    L.append(f"| Günlük net süre = `Day` kolonu | {len(cmp)} kişi-gün | {int(bad.sum())} | {'✅' if not bad.any() else '❌'} |")
    files = sorted(glob.glob(str(s.resolve(cfg.bookings.params["path"]))))
    mine = raw.bookings.assign(m=raw.bookings["out_minute"] - raw.bookings["in_minute"]).groupby("employee_id")["m"].sum()
    for f in files:
        tot, grand = source_totals(f)
        t = pd.Series(tot, dtype=float)
        j = pd.concat([t.rename("src"), mine.rename("mine")], axis=1).dropna(subset=["src"])
        nb = int((j["src"] != j["mine"]).sum())
        L.append(f"| Çalışan aylık toplam = `Total` satırı ({f.split('/')[-1]}) | {len(j)} çalışan | {nb} | {'✅' if nb == 0 else '❌'} |")
        if grand is not None:
            ok = int(mine.sum()) == grand
            L.append(f"| Genel toplam = `Sum total` | {grand // 60}:{grand % 60:02d} | {0 if ok else 1} | {'✅' if ok else '❌'} |")
    L.append("")
    roster = raw.employees["employee_id"].nunique()
    seen = present["employee_id"].nunique()
    L.append(f"- Rapordaki çalışan: **{roster}**, en az bir okutması olan: **{seen}**, "
             f"dönem boyunca hiç okutması olmayan: **{roster - seen}**.")
    L.append(f"- Eksik okutmalı (giriş veya çıkışı tek kalan) kişi-gün: **{int(present['missing_swipe'].sum())}** "
             f"/ {len(present)} ({pct(present['missing_swipe'].sum(), len(present))}). Bu günlerde sistemin `Day` "
             "değeri yalnız eşleşmiş çiftleri toplar → çalışma süresi olduğundan düşük görünür.\n")

    # ---------------------------------------------------------------- 2
    L.append("## 2. DAX (yazıldığı gibi) ↔ Uygulama (düzeltilmiş)\n")
    sm = eng.summary(Filters(), "total")
    wd = sm["period"]["working_days"]
    act = fact[fact["is_active"]]
    allp = act[act["present"]]
    wdp = allp[allp["is_workday"]]
    th = rules.thresholds
    # DAX tek sabit eşik kullanır; karşılaştırma için varsayılan mesai düzeninin eşikleri alınır
    ds = next(x for x in rules.shifts if x.key == rules.default_shift)
    dax_office = len(allp)  # tarih filtresi hafta sonunu dışlamıyor
    hc = sm["headcount"]
    L.append("| Ölçü | DAX mantığı | DAX sonucu | Uygulama | Fark nedeni |\n|---|---|---|---|---|")
    L.append(f"| Ofise Gelen (toplam) | Tüm takvim günleri, payda yalnız iş günü | {dax_office} | {sm['metrics']['office']['total']} | "
             f"Hafta sonu/tatil girişleri ({dax_office - sm['metrics']['office']['total']}) payda dışı günlerden paya ekleniyor |")
    dax_kaydi = hc * wd - dax_office
    L.append(f"| Kaydı Olmayan (Card) | Toplam×İşGünü − Ofis − Uzaktan − İzin − Seyahat | {dax_kaydi:.0f} | {sm['metrics']['no_record']['total']} | "
             "Çıkarma yöntemi; hafta sonu girişleri ve çakışan kayıtlar (ör. aynı gün ofis+seyahat) iki kez düşülür, sonuç negatif olabilir (DAX 0'a kırpıyor) |")
    for key, label, cond in (
        ("late", "Geç Giriş", lambda d: d["first_in"] > to_min(th.late_after)),
        ("early", "Erken Çıkış", lambda d: d["last_out"].notna() & (d["last_out"] < to_min(ds.early_before))),
        ("overtime", "Mesaiye Kalan", lambda d: d["last_out"].notna() & (d["last_out"] > to_min(ds.overtime_after))),
    ):
        dax = int(cond(allp).fillna(False).sum())
        L.append(f"| {label} | COUNT(Merged[İsim]), hafta sonu dahil | {dax} | {sm['metrics'][key]['total']} | Hafta sonu satırları |")
    dax_night = int(((allp["last_out"] < 360) & ((allp["first_in"] > 1200) | ((allp["first_in"] > 0) & (allp["first_in"] < 360)))).sum())
    L.append(f"| Gece Çalışan | Çıkış<06:00 VE (Giriş>20:00 veya 00–06) — aynı gün satırında | {dax_night} | {sm['metrics']['night']['total']} | "
             "İlk giriş/son çıkış aynı takvim gününde olduğundan 'Giriş>20:00 ve Çıkış<06:00' pratikte imkânsız → DAX hep ~0 döner |")
    L.append("")

    # ---------------------------------------------------------------- 3
    L.append("## 3. Çalışma süresi kovaları\n")
    L.append("DAX etiketleri ile sınırlar uyuşmuyor: `0-5 Saat` = [0,6), `6-8 Saat` = [6,8), `9-11 Saat` = **[8,11)**, `11+` = [11, 23:59). "
             "Uygulamada etiketler sınırlarla aynı yazılır (`config/rules.yaml`).\n")
    L.append("| Kova | Net (giriş-çıkış çiftleri) | Oran | Ofiste bulunma (ilk giriş → son çıkış) | Oran |\n|---|---|---|---|---|")
    for b, bs in zip(sm["work_hours"], sm["work_hours_span"]):
        L.append(f"| {b['label']} | {b['total']} | {b['pct_of_present']:.1%} | {bs['total']} | {bs['pct_of_present']:.1%} |")
    L.append("")

    # ---------------------------------------------------------------- 4
    L.append("## 4. Eşik duyarlılığı (iş günleri, ofise gelenlere oran)\n")
    L.append("Power BI'daki `Gec_Giris_Saatleri`, `Erken_Cikis_Saatleri`, `Mesai_Saatleri` kolonlarının değerleri paylaşılmadı. "
             "Aşağıdaki tablo hangi eşiğin hangi oranı verdiğini gösterir; Power BI ekranındaki oranla eşleşen eşik `rules.yaml`'a yazılmalı.\n")
    L.append("| Eşik | Geç giriş (ilk giriş > eşik) | Erken çıkış (son çıkış < eşik) | Mesai (son çıkış > eşik) |\n|---|---|---|---|")
    n = len(wdp)
    for hhmm in ("08:30", "08:45", "09:00", "09:15", "09:30", "17:00", "17:30", "18:00", "18:30", "19:00"):
        m = to_min(datetime.strptime(hhmm, "%H:%M").time())
        late = (wdp["first_in"] > m).sum() if hhmm < "12:00" else None
        early = (wdp["last_out"] < m).sum() if hhmm > "12:00" else None
        ot = (wdp["last_out"] > m).sum() if hhmm > "12:00" else None
        L.append(f"| {hhmm} | {pct(late, n) if late is not None else ''} | {pct(early, n) if early is not None else ''} | {pct(ot, n) if ot is not None else ''} |")
    L.append("")
    L.append(f"Ortalama ilk giriş **{sm['times']['avg_first_in']}**, son çıkış **{sm['times']['avg_last_out']}**, "
             f"net süre **{sm['times']['avg_net']}**, ofiste bulunma **{sm['times']['avg_span']}**, mola **{sm['times']['avg_break']}** "
             "(mola yalnız eksik okutması olmayan günlerden).\n")

    text = "\n".join(L)
    if write:
        out = s.project_root / "docs" / "FORMULA_VALIDATION_RESULTS.md"
        out.write_text(text, encoding="utf-8")
        print(f"Yazıldı: {out}")
    return text


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    print(main(a.write))
