"""Referans dosya şablonları ve (opsiyonel) DEMO verisi üretir.

    python -m scripts.make_reference_files            # boş şablonlar -> data/reference/templates/
    python -m scripts.make_reference_files --demo     # + sahte HR/izin -> data/reference/demo/

DEMO dosyaları gerçek değildir: PDKS dosyasındaki kişilere rastgele departman ve izin
atanır. Yalnızca arayüzü denemek içindir (PDKS_SOURCES_FILE=config/sources.demo.yaml).
"""
from __future__ import annotations

import argparse
import random

import pandas as pd
import yaml

from app.core.config import get_settings, load_rules, load_sources
from app.ingestion.registry import build

DEMO_ORG = {
    "Bilgi Teknolojileri": ["İş Analitikleri Bölümü", "Sistem ve Altyapı Bölümü", "Tedarik Zinciri Çözümleri Bölümü",
                            "Finansal Çözümler Bölümü", "Bilgi Güvenliği Direktörlüğü", "Servis Yönetimi Bölümü"],
    "Finans & Mali İşler": ["Muhasebe Müdürlüğü", "Bütçe Planlama ve Raporlama Direktörlüğü", "Hazine Müdürlüğü"],
    "İnsan Kaynakları": ["İnsan Kaynakları Bölümü", "Yetenek Kazanımı Müdürlüğü"],
    "Hukuk": ["Hukuk ve Uyum Direktörlüğü"],
    "Strateji": ["Strateji ve Kurumsal Gelişim Grubu"],
}
TITLES = ["Uzman", "Uzman", "Uzman", "Kıdemli Uzman", "Şef", "Müdür", "Direktör", "Koordinatör"]


def main(demo: bool) -> None:
    s = get_settings()
    cfg = yaml.safe_load(s.sources_file.read_text(encoding="utf-8"))
    tdir = s.project_root / "data" / "reference" / "templates"
    tdir.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(columns=list(cfg["employees"]["params"]["column_map"])).to_excel(tdir / "hr_master.template.xlsx", index=False)
    pd.DataFrame(columns=list(cfg["absences"]["params"]["column_map"])).to_excel(tdir / "absences.template.xlsx", index=False)
    print(f"Şablonlar: {tdir}")
    if not demo:
        return

    rnd = random.Random(42)
    src = build(load_sources().bookings, s)
    roster = src.roster()
    bookings = src.load()
    rows = []
    for r in roster.itertuples(index=False):
        div = rnd.choice(list(DEMO_ORG))
        rows.append({
            "Sicil": r.employee_id, "Ad Soyad": r.full_name, "Şirket Kodu": r.company_code, "Şirket": r.company_name,
            "Lokasyon": "Merkez", "Matris": div, "Bölüm": rnd.choice(DEMO_ORG[div]),
            "Pozisyon": None, "Ünvan": rnd.choice(TITLES), "İşe Giriş Tarihi": None, "İşten Ayrılma Tarihi": None,
        })
    hr = pd.DataFrame(rows)
    hr["Pozisyon"] = hr["Bölüm"].str.replace(" Bölümü| Müdürlüğü| Direktörlüğü| Grubu", "", regex=True) + " " + hr["Ünvan"]

    rules = load_rules()
    start, end = bookings["date"].min().to_period("M").start_time, bookings["date"].max()
    days = [d for d in pd.date_range(start, end) if d.weekday() not in rules.calendar.weekend_days]
    seen = set(zip(bookings["employee_id"], bookings["date"]))
    ab = []
    types = ["Yıllık İzin"] * 4 + ["Uzaktan Çalışma"] * 4 + ["Görevli - Günlük"] * 2 + ["Vizite İzni(Ücretli)", "İdari İzin"]
    for emp in roster["employee_id"]:
        for d in days:
            if (emp, d) not in seen and rnd.random() < 0.35:
                ab.append({"Sicil": emp, "Takvim Günü": d.date(), "İzin Türü": rnd.choice(types)})
    ddir = s.project_root / "data" / "reference" / "demo"
    ddir.mkdir(parents=True, exist_ok=True)
    hr.to_excel(ddir / "hr_master.demo.xlsx", index=False)
    pd.DataFrame(ab).to_excel(ddir / "absences.demo.xlsx", index=False)
    print(f"DEMO: {len(hr)} çalışan, {len(ab)} izin satırı -> {ddir}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--demo", action="store_true")
    main(ap.parse_args().demo)
