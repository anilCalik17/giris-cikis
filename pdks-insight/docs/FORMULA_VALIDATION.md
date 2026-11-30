# DAX Ölçüleri — İnceleme ve Uygulamadaki Karşılıkları

Kaynak: Power BI modelindeki `pdks_formüller` export'u (tablo 13 ve 19 ölçüleri).
Sayısal karşılaştırma: [`FORMULA_VALIDATION_RESULTS.md`](FORMULA_VALIDATION_RESULTS.md) (script ile yeniden üretilir).

## Özet

| # | Bulgu | Etkilenen ölçüler | Etki | Uygulamadaki çözüm |
|---|---|---|---|---|
| F1 | Tarih filtresi hafta sonu/tatili dışlamıyor ama payda yalnız iş günü (`Date_Diff_Calisma`) | Ofise_Gelen*, Gec_Giris*, Erken_Cikis*, Mesaiye_Kalan*, Work_Hour_All | Oranlar şişer; Ocak 2026'da ofis +12, geç giriş +12 kişi-gün | İş günü KPI'ları yalnız iş günlerinden; hafta sonu/tatil ayrı `offday` bloğunda |
| F2 | "Ofise Gelen" üç farklı tanımla hesaplanıyor: kart `SUMMARIZE` (tekil kişi-gün + istihdam filtresi), bar chart'lar `COUNT(Merged[İsim])` (satır sayısı, istihdam filtresi yok) | Ofise_Gelen_Personel_Sayisi vs Sayfa2_BarChart / Sayfa3_BarChart / Ofise_Gelen(Tatil) | Aynı filtrede kart ile grafik farklı sayı gösterebilir | Tek olgu tablosu (`fact_person_day`), tüm görseller aynı kaynaktan |
| F3 | Geç/erken/mesai `COUNT(Merged[İsim])`: tekil kişi-gün değil, işten ayrılma/işe giriş filtresi yok | Gec_Giris*, Erken_Cikis*, Mesaiye_Kalan* | Mükerrer satır veya ayrılmış personel sayılır | Kişi-gün bazında bayrak, yalnız aktif günler |
| F4 | Kaydı Olmayan (kart) **çıkarma** ile: `Toplam×Gün − Ofis − Uzaktan − İzin − Seyahat` | Kaydı_Olmayan(Card), Sayfa1_BarChart | Çakışan kayıtlar iki kez düşülür, hafta sonu girişleri düşülür, sonuç negatif olabilir (0'a kırpılıyor). Sayfadaki `Kaydı_Olmayan_Calisan` (küme mantığı) ile farklı sonuç | Her kişi-güne **tek durum** atanır (öncelik: ofis > seyahat > uzaktan > izin > kayıt yok). Toplam her zaman kapasiteye eşit |
| F5 | `[Takvim Günü] <> VALUES('Resmi Tatil Günleri'[Date])` | Kaydı_Olmayan_Calisan | Seçili aralıkta **birden fazla** resmi tatil varsa ölçü hata verir (VALUES çok satır döner) | Takvim tablosunda `is_workday` bayrağı. DAX düzeltmesi: `NOT [Takvim Günü] IN VALUES('Resmi Tatil Günleri'[Date])` |
| F6 | `Toplam_Calisan_Sayisi` takvim günü ortalaması (hafta sonu dahil) ve **tam sayıya yuvarlanıyor**, sonra iş günüyle çarpılıyor | Tüm % ölçüleri, Kaydı Olmayan | Dönem içinde işe giriş/çıkış varsa kapasite yanlış; yuvarlama × 147 gün = onlarca kişi-gün sapma | Kapasite = aktif kişi × iş günü toplamı (gerçek); headcount = kapasite / iş günü |
| F7 | `İşten Ayrılma Tarihi >= MIN(Date)` — aktif personelde bu alan BOŞ ise BLANK karşılaştırması FALSE döner | Calisan_Sayisi ve tüm istihdam filtreleri | Aktif çalışan sayılmaz (HR raporu `31.12.9999` gibi bir değer basmıyorsa) | Boş çıkış tarihi = hâlâ çalışıyor |
| F8 | `Date_Diff_Tatil`: `(Cumartesi OR Pazar) AND Tatil_Günleri_Filter="Tatil"` | Tatil sayfası ölçüleri | Hafta içine denk gelen resmi tatiller (ör. 1 Ocak Perşembe) muhtemelen dışarıda kalıyor | `off_days` = hafta sonu ∪ tam gün resmi tatil (`holidays_tr.csv`) |
| F9 | Tatil sayfası ölçüleri (`Ofise_Gelen(Tatil)`, `Uzaktan_Calisan(Tatil)`, `Izinli_Olan(Tatil)`) içinde tatil günü filtresi ve istihdam filtresi yok | Sayfa3 | Sayfa/görsel filtresine bağımlı; filtre kaldırılırsa tüm günleri sayar | `offday` bloğu kendi içinde filtreli |
| F10 | Gece çalışanı: aynı satırda `Çıkış < 06:00` **ve** `Giriş > 20:00` | Gece_Calisanlar | İlk giriş/son çıkış aynı takvim gününde → koşul pratikte hiç sağlanmaz (ekranda 0) | Gece penceresinde (22:00–06:00) okutma olan gün; pencere `rules.yaml` |
| F11 | Süre kovası etiketleri sınırlarla uyuşmuyor: "0-5" = [0,6), "9-11" = **[8,11)**; 23:59 hariç | Work_Hour_All | Yanlış yorum (8 saat çalışan "9-11" grubunda) | Etiketler sınırlardan üretilir, `rules.yaml` |
| F12 | `Izin_Gunleri_Calisan(Percent)` her iki modda `/[Toplam_Calisan_Sayisi]` | Devamsızlık türleri | "Toplam" modunda oran iş günü katı kadar şişer (>%100 olabilir) | Toplam: `/ kapasite`, Ortalama: `/ headcount` |
| F13 | "Ortalama" modunda önce `ROUND(x/gün, 0)` sonra oran | Tüm kartlar | Küçük birimlerde değer 0'a düşer, oran kaybolur | API ondalıklı döner, UI yuvarlar |
| F14 | Yüzde metni `ROUND(x,2)*100 & "%"` | Kartlar | Kayan nokta artığı (`7.000000000000001%`), 1 puan hassasiyet | API oranı ham döner, biçimleme UI'da |
| F15 | Eksik okutma: süre yalnız eşleşmiş çiftlerden → %14 kişi-günde süre eksik | Work_Hour_All, average_sure | "0–5 saat" kovası şişer | `duration_basis: net/span` seçilebilir + "Eksik okutma" veri kalitesi KPI'ı |
| F16 | Erken çıkış, yarım gün izin / görevli günlerini ayırt etmiyor | Erken_Cikis* | Meşru erken çıkışlar "erken" görünür | İzin kaynağı eklendiğinde `travel/leave` günleri durum önceliğiyle ayrılır; yarım gün izin için TODO (README) |

## Eşleme tablosu

| DAX ölçüsü | API alanı | Not |
|---|---|---|
| `Toplam_Calisan_Sayisi` | `summary.headcount` | iş günü ortalaması (F6) |
| `Date_Diff_Calisma` / `Date_Diff_Tatil` | `period.working_days` / `period.off_days` | |
| `Ofise_Gelen_Personel_Sayisi` | `metrics.office` | `value`, `total`, `average`, `pct` |
| `Uzaktan_Calisan_Sayisi` | `metrics.remote` | izin kaynağı gerekli |
| `İzinli_Calisan_Sayisi` | `metrics.leave` | izin kaynağı gerekli |
| `Seyahat_Eden_Sayisi` | `metrics.travel` | `absence_type_map` |
| `Kaydı_Olmayan(Card)` / `Kaydı_Olmayan_Calisan` | `metrics.no_record` | tek tanım (F4) |
| `Gec_Giris_Yapan_Personel_Sayisi` | `metrics.late` | + `pct_of_present` |
| `Erken_Cikis_Yapan_Personel` | `metrics.early` | |
| `Mesaiye_Kalan_Personel_Sayısı` | `metrics.overtime` | |
| `Gece_Calisanlar` | `metrics.night` | tanım değişti (F10) |
| `Work_Hour_All(+Percent)` | `work_hours[]` | |
| `*_BarChart(+Percent)` | `GET /api/breakdown?by=company|division|department|employee` | |
| `Ofise_Gelen(Tatil)` vb. | `summary.offday` | |
| `average_giris/cikis/sure/total_sure/ara_suresi` | `times.avg_first_in/avg_last_out/avg_net/avg_span/avg_break` | mola yalnız eksiksiz günlerden |
| `Giris_Last` / `Cikis_Last` | `employees/{id}.days[].first_in/last_out` | |
| `*_Filter` ölçüleri (HR/İzin/Ofis/Seyahat çalışma filtresi) | `fact.is_active` | görsel filtresi yerine veri katmanında |

## Doğrulanması gereken varsayımlar

1. **Eşikler** — `Gec_Giris_Saatleri`, `Erken_Cikis_Saatleri`, `Mesai_Saatleri` kolonlarının gerçek değerleri (sabit mi, lokasyon/kişi bazlı mı?). Varsayılan: 09:00 / 17:00 / 18:30. Kişi bazlıysa HR master'a `late_after/early_before/overtime_after` kolonu eklenir.
2. **HR raporunda aktif çalışanın `İşten Ayrılma Tarihi`** boş mu, placeholder mı? (F7)
3. **`Tatil_Günleri_Filter`** kolonunun tanımı (F8).
4. **Seyahat** kaynağı (`Fact__Seyahat`) ayrı tablo mu, izin türü mü? Uygulama ikisini de destekler: ayrı dosya `category=travel` ile veya `absence_type_map`.
5. Ocak 2026 dosyasında 136 çalışandan **34'ünün hiç okutması yok** — sahada çalışan / kart kullanmayan / ayrılmış personel olabilir; HR master ile netleşir.
