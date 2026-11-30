# PDKS Insight

Personel Devam Kontrol Sistemi (kart giriş/çıkış) verisinden üst yönetim için devam, mesai düzeni ve çalışma süresi analitiği.
Power BI'daki "PDKS Dashboard" raporunun yerine geçen, kaynak bağımsız bir Python API + React arayüzü.

```
pdks-insight/
├── backend/                 FastAPI + pandas hesaplama motoru
│   ├── app/
│   │   ├── core/config.py           Ayarlar (.env, PDKS_ önekli) + YAML yükleyiciler
│   │   ├── domain/schemas.py        Kanonik veri sözleşmeleri (bookings, employees, absences, holidays)
│   │   ├── ingestion/               Kaynak adaptörleri — Excel bugün, API yarın
│   │   │   ├── base.py                  DataSource arayüzü
│   │   │   ├── booking_evaluation_excel.py  PDKS "Booking evaluation" raporu ayrıştırıcı
│   │   │   ├── tables.py                Excel / CSV / REST API genel adaptörleri
│   │   │   └── registry.py              sources.yaml -> adaptör -> kanonik tablo
│   │   ├── pipeline/attendance.py   Okutmalar -> kişi-gün olgu tablosu (fact_person_day)
│   │   ├── metrics/engine.py        KPI motoru (DAX ölçülerinin karşılığı)
│   │   ├── store.py                 Bellek içi veri deposu + yeniden yükleme
│   │   ├── api/routes.py            REST uçları
│   │   └── main.py                  Uygulama; frontend/dist varsa onu da servis eder
│   ├── config/
│   │   ├── rules.yaml               İş kuralları (eşikler, süre kovaları, durum önceliği, izin türü eşlemesi)
│   │   ├── sources.yaml             Gerçek veri kaynakları
│   │   └── sources.demo.yaml        DEMO kaynakları (sahte departman/izin)
│   ├── scripts/
│   │   ├── validate_formulas.py     Formül doğrulama raporu üretir
│   │   └── make_reference_files.py  HR/izin şablonları ve demo veri
│   └── tests/                       pytest (iş kuralları + kaynak dosya doğrulaması)
├── frontend/                React 18 + Vite + TypeScript + ECharts
│   └── src/
│       ├── api/                     Tipler + react-query kancaları
│       ├── lib/                     filtre durumu (URL'de), biçimleme, renk sistemi
│       ├── components/              Layout, FilterBar, MultiSelect, Chart, StatusStrip, RankedBars, DataTable
│       └── pages/                   Overview, Discipline, WorkHours, OffDays, Units, Person
├── data/
│   ├── raw/                     PDKS Excel dosyaları (aylık; glob ile hepsi okunur)  — git'e girmez
│   └── reference/               holidays_tr.csv, hr_master.xlsx, absences.xlsx, templates/, demo/
└── docs/
    ├── FORMULA_VALIDATION.md          DAX ölçülerinin incelemesi, bulgular, eşleme tablosu
    └── FORMULA_VALIDATION_RESULTS.md  Script çıktısı (sayısal karşılaştırma)
```

## Hızlı başlangıç

Gereksinimler: Python 3.11+, Node 18+.

```bash
# 1) Backend
cd backend
python -m venv .venv && source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000                 # http://127.0.0.1:8000/docs

# 2) Frontend (ayrı terminal)
cd frontend
npm install
npm run dev                                               # http://localhost:5173  (/api -> :8000 proxy)
```

Demo modu (HR master ve izin verisi yokken departman kırılımını görmek için — **veriler sahtedir**):

```bash
cd backend
python -m scripts.make_reference_files --demo
PDKS_SOURCES_FILE=config/sources.demo.yaml uvicorn app.main:app --reload     # Windows: set PDKS_SOURCES_FILE=...
```

Tek port ile üretim: `cd frontend && npm run build` → `uvicorn app.main:app` hem API'yi hem `frontend/dist`'i servis eder.

## Ekranlar

| Rota | Ekran | Power BI karşılığı |
|---|---|---|
| `/` | **Genel bakış** — kişi-günlerin durum dağılımı (ofis/uzaktan/seyahat/izin/kaydı yok), günlük ofis doluluğu, haftanın günleri, matris/bölüm kıyası | PDKS Dashboard-1 |
| `/mesai` | **Mesai düzeni** — geç giriş, erken çıkış, mesai, gece; ortalama saatler; bölüm tablosu; kişi listesi | PDKS Dashboard-2 + ortalama saat matrisi |
| `/sure` | **Çalışma süresi** — süre kovaları, günlük değişim, bölüm ortalamaları | Çalışma Süresi Dağılımı sayfası |
| `/tatil` | **Tatil günleri** — hafta sonu/resmi tatilde ofis, uzaktan, izin | İzin ve Tatil Günlerinde Çalışanlar |
| `/birimler` | **Birimler** — Matris → Bölüm → Kişi drill-down | Kart tıklama + detay tabloları |
| `/kisi/:sicil` | **Kişi detayı** — takvim, günlük ilk giriş/son çıkış, tüm okutma çiftleri, bayraklar | Personel Giriş/Çıkış Bilgileri |

Tüm filtreler (dönem, matris, bölüm, kişi arama, Günlük ortalama / Dönem toplamı) URL'de tutulur; link paylaşılınca aynı görünüm açılır.

## Veri modeli ve hesaplama

**Tek olgu tablosu:** her (çalışan × takvim günü) için bir satır. Kolonlar: aktif mi (işe giriş/çıkış tarihi), iş günü mü, ilk giriş, son çıkış, net süre (eşleşen çiftler), ofiste bulunma (ilk→son), mola, eksik okutma, izin kategorileri, **tek durum** ve bayraklar (geç/erken/mesai/gece), süre kovası, organizasyon boyutları.

Durum ataması `rules.yaml → status_precedence` sırasıyla yapılır (varsayılan: ofis > seyahat > uzaktan > izin > kaydı yok). Bu sayede
`Ofis + Uzaktan + Seyahat + İzin + Kaydı yok = Kapasite` her zaman sağlanır — Power BI'daki çıkarma yöntemindeki negatif sonuç ve çift sayım sorunu ortadan kalkar.

| Kavram | Tanım |
|---|---|
| Kapasite | Aktif çalışan × iş günü (kişi-gün) |
| Headcount | Kapasite / iş günü sayısı |
| Günlük ortalama | Toplam / iş günü sayısı |
| Oran (`pct`) | Toplam / kapasite |
| `pct_of_present` | Toplam / ofise gelinen kişi-gün (geç/erken/mesai için yönetimin sorduğu oran) |
| İş günü | Hafta sonu değil ve tam gün resmi tatil değil (arife = iş günü, ayarlanabilir) |

Tüm DAX ↔ API eşlemesi ve bulunan hatalar: **[docs/FORMULA_VALIDATION.md](docs/FORMULA_VALIDATION.md)**.

### Doğrulama durumu (Ocak 2026 dosyası)

- Ayrıştırıcının hesapladığı günlük net süre, PDKS'nin `Day` kolonuyla **1713/1713 kişi-günde** birebir aynı; çalışan toplamları (102/102) ve genel toplam (13054:59) tutuyor.
- 136 çalışandan 34'ünün ay boyunca hiç okutması yok; ofis günlerinin %14'ünde eksik okutma var.
- DAX ölçülerinde 16 bulgu (hafta sonu girişlerinin paya eklenmesi, Kaydı Olmayan çıkarma yöntemi, `VALUES` hatası, gece ölçüsünün hep 0 dönmesi, kova etiketleri vb.).

Yeniden üretmek için: `cd backend && python -m scripts.validate_formulas --write`

## Yeni veri ekleme

| Veri | Nereye | Not |
|---|---|---|
| Aylık PDKS raporu | `data/raw/*.xlsx` | Aynı formatta her ay dosya bırakmak yeterli; mükerrer satırlar atılır |
| HR master | `data/reference/hr_master.xlsx` | Şablon: `data/reference/templates/hr_master.template.xlsx`. Kolon adları `sources.yaml → column_map` ile eşlenir |
| İzin / uzaktan / seyahat | `data/reference/absences.xlsx` | `Sicil, Takvim Günü, İzin Türü`. Tür → kategori eşlemesi `rules.yaml → absence_type_map` |
| Resmi tatiller | `data/reference/holidays_tr.csv` | 2026 girildi; `fraction=0.5` arife |

Dosya ekledikten sonra: `POST /api/admin/reload` (veya sunucuyu yeniden başlat).

Mesai düzeni günün ilk girişine göre seçilir (`rules.yaml → shifts`): 08:30'dan önce giriş → 08:00–17:30 (erken çıkış 17:00 öncesi, mesai 18:00 sonrası), 08:30 ve sonrası → 08:30–18:00 (erken çıkış 17:30 öncesi, mesai 18:30 sonrası). Çalışma süresi `net` (giriş-çıkış çiftleri) ve `ofiste bulunma` (ilk giriş → son çıkış) olarak ayrı ayrı hesaplanır.

Kişi bazlı eşik gerekiyorsa (esnek mesai, vardiya) HR master'a `late_after`, `early_before`, `overtime_after` kolonları (`HH:MM`) eklenir; genel eşiği override eder.

## Excel'den API'ye geçiş

Hesaplama katmanı kaynağı bilmez; yalnız kanonik şemayı (`app/domain/schemas.py`) bilir.

1. Basit durum — JSON dönen bir uç varsa yalnızca config değişir:
   ```yaml
   # backend/config/sources.yaml
   bookings:
     kind: rest_api
     params:
       base_url: "https://pdks.firma.local/api"
       endpoint: "/bookings"
       auth_env: PDKS_API_TOKEN
       records_path: "items"
       column_map: { SicilNo: employee_id, Tarih: date, Giris: in_minute, Cikis: out_minute }
   ```
2. Özel format (sayfalama, OAuth, SAP OData, SQL view): `app/ingestion/` altına `DataSource` alt sınıfı yazın, `registry.py`'de `register("kind", Sınıf)` ile kaydedin. `load()` kanonik kolonları döndürmeli (saatler gece yarısından itibaren dakika).
3. Zamanlanmış yenileme: işletim sistemi zamanlayıcısı/cron ile `curl -X POST http://host:8000/api/admin/reload`.

## API

| Uç | Açıklama |
|---|---|
| `GET /api/health` | Yükleme zamanı, dosyalar, veri notları |
| `POST /api/admin/reload` | Kaynakları yeniden okur |
| `GET /api/rules` | Aktif eşikler ve kovalar |
| `GET /api/filters` | Filtre seçenekleri (şirket, matris, bölüm, kişi, tarih sınırları) |
| `GET /api/summary` | KPI'lar, süre kovaları, tatil bloğu, ortalama saatler, veri kalitesi |
| `GET /api/breakdown?by=company\|division\|department\|employee\|weekday\|position\|title\|location` | Aynı KPI seti, gruplu |
| `GET /api/trend` | Günlük seri |
| `GET /api/employees/{sicil}` | Kişi profili, istatistik, gün gün okutmalar |

Ortak filtre parametreleri: `start, end (YYYY-MM-DD), company*, division*, department*, position*, employee*, q, mode=average|total` (`*` tekrarlanabilir). Etkileşimli dokümantasyon: `/docs`.

## Tasarım kararları

- **Kitle C-level:** açık zemin, lacivert (#16325C) gövde rengi, tek vurgu mavisi; durum renkleri (ofis/uzaktan/seyahat/izin) renk körlüğü doğrulayıcısından geçti, "kaydı yok" bilinçli olarak nötr gri. Renkler `frontend/src/lib/theme.ts` ve `styles.css` başındaki değişkenlerde.
- Ana görsel altı ayrı kart yerine **tek durum şeridi**: kişi-günlerin nereye gittiğini tek bakışta gösterir; her segmentin sayısı ve oranı altında yazılı.
- Uzun Türkçe birim adları için grafik kütüphanesi yerine HTML sıralı çubuklar; her satır tıklanıp alt kırılıma inilir.
- Yazı tipi Instrument Sans npm paketinden gömülü (kurum ağında Google Fonts erişimi gerekmez); sayılar tabular.

## Claude Code ile devam

Repo kökünde `CLAUDE.md` var; Claude Code oturum başında okur. Önerilen sıradaki işler:

- [ ] Power BI'daki eşik kolonlarının gerçek değerlerini `rules.yaml`'a gir; `docs/FORMULA_VALIDATION_RESULTS.md` §4 tablosu ile eşleştir.
- [ ] Gerçek HR master ve izin/seyahat export'larını bağla; `column_map`'leri kaynak kolon adlarına göre düzelt.
- [ ] Yarım gün izin / görevli günlerinde erken çıkış ve geç girişi muaf tut (absences'a `part_of_day` kolonu).
- [ ] Kalıcı katman: `store.py` içinde olgu tablosunu DuckDB/Postgres'e yaz; çok aylık veride yanıt süresi için.
- [ ] Kimlik doğrulama (kurumsal SSO / Entra ID) ve rol bazlı görünürlük — kişi detayı kişisel veridir (KVKK).
- [ ] Excel/PDF dışa aktarım (birim ve kişi tabloları).
- [ ] Koyu tema (renk değerleri koyu yüzeyde ayrıca doğrulanmalı).
- [ ] Frontend kod bölme (ECharts paketi ~500 kB; sayfa bazlı `lazy`).

## Test

```bash
cd backend && pytest -q          # 9 test: iş kuralları (sentetik) + gerçek dosya doğrulaması
cd frontend && npm run typecheck
```

## Kişisel veri

`data/raw` ve `data/reference/*.xlsx` kişisel veri içerir, `.gitignore`'dadır. Uygulama kimlik doğrulaması eklenmeden kurum ağı dışına açılmamalıdır.
