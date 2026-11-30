# CLAUDE.md — PDKS Insight

Bu dosya Claude Code için proje kılavuzudur. Ayrıntılı tanıtım: README.md. Formül kararları: docs/FORMULA_VALIDATION.md.

## Komutlar
- Backend: `cd backend && uvicorn app.main:app --reload --port 8000`
- Demo veriyle: `PDKS_SOURCES_FILE=config/sources.demo.yaml uvicorn app.main:app --reload`
- Test: `cd backend && pytest -q` — her değişiklikten sonra çalıştır
- Formül raporu: `cd backend && python -m scripts.validate_formulas --write`
- Frontend: `cd frontend && npm run dev` / `npm run typecheck` / `npm run build`

## Mimari kurallar
- Veri akışı tek yönlü: `ingestion` (kaynak -> kanonik şema) -> `pipeline/attendance.py` (fact_person_day) -> `metrics/engine.py` -> `api`.
- Hesaplama katmanı kaynak formatını bilmez. Yeni kaynak = yeni `DataSource` + `registry.register` + `sources.yaml`. Engine'e kaynak özel kod ekleme.
- Kanonik kolon adları yalnızca `app/domain/schemas.py`'de tanımlanır; yeni kolon önce oraya eklenir.
- Saatler dakika (int, gece yarısından itibaren), tarihler normalize `Timestamp`.
- İş kuralı sabitleri koda gömülmez -> `config/rules.yaml` + `Rules` modeli.
- Her KPI kişi-gün olgu tablosundan türetilir; "çıkarma ile kalan" hesap yapma (bkz. F4).
- Yeni KPI eklerken: `_aggregate` (sayım) + `_shape` (biçim) + `api/types.ts` + test.

## Frontend kuralları
- Filtre durumu URL'de (`lib/filters.tsx`); sayfa içi state yalnız görsel tercihler için.
- Renkler yalnız `lib/theme.ts` / `styles.css` değişkenlerinden. Kategorik durum renkleri sabit sıralı; yeni seri rastgele renk almaz.
- Tek y-ekseni; çift eksenli grafik yok. Grafiklerde tooltip zorunlu, ≥2 seri varsa legend.
- Metinler Türkçe, cümle düzeni (Title Case / BÜYÜK HARF etiket yok).

## Açık varsayımlar (kullanıcıya sorulacak)
- Geç giriş eşiği (şu an 09:00, mesai düzeninden bağımsız). Erken çıkış / mesai eşikleri mesai düzenine bağlı (`rules.yaml → shifts`): 08:00–17:30 (erken çıkış 17:00 öncesi, mesai 18:00 sonrası), 08:30–18:00 (erken çıkış 17:30 öncesi, mesai 18:30 sonrası).
- HR raporunda aktif çalışanın işten ayrılma tarihi boş mu?
- Seyahat verisi ayrı tablo mu, izin türü mü?
