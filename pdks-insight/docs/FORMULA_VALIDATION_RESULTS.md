# Formül Doğrulama Sonuçları

_Üretildi: 2026-11-30 10:58 — `python -m scripts.validate_formulas --write`_

## 1. Ayrıştırıcı ↔ PDKS sistem hesapları

| Kontrol | Kapsam | Uyuşmayan | Sonuç |
|---|---|---|---|
| Günlük net süre = `Day` kolonu | 1713 kişi-gün | 0 | ✅ |
| Çalışan aylık toplam = `Total` satırı (giris_cikis_ocak_2026.xlsx) | 102 çalışan | 0 | ✅ |
| Genel toplam = `Sum total` | 13054:59 | 0 | ✅ |

- Rapordaki çalışan: **136**, en az bir okutması olan: **102**, dönem boyunca hiç okutması olmayan: **34**.
- Eksik okutmalı (giriş veya çıkışı tek kalan) kişi-gün: **246** / 1713 (14.4%). Bu günlerde sistemin `Day` değeri yalnız eşleşmiş çiftleri toplar → çalışma süresi olduğundan düşük görünür.

## 2. DAX (yazıldığı gibi) ↔ Uygulama (düzeltilmiş)

| Ölçü | DAX mantığı | DAX sonucu | Uygulama | Fark nedeni |
|---|---|---|---|---|
| Ofise Gelen (toplam) | Tüm takvim günleri, payda yalnız iş günü | 1713 | 1701 | Hafta sonu/tatil girişleri (12) payda dışı günlerden paya ekleniyor |
| Kaydı Olmayan (Card) | Toplam×İşGünü − Ofis − Uzaktan − İzin − Seyahat | 1143 | 1155 | Çıkarma yöntemi; hafta sonu girişleri ve çakışan kayıtlar (ör. aynı gün ofis+seyahat) iki kez düşülür, sonuç negatif olabilir (DAX 0'a kırpıyor) |
| Geç Giriş | COUNT(Merged[İsim]), hafta sonu dahil | 251 | 239 | Hafta sonu satırları |
| Erken Çıkış | COUNT(Merged[İsim]), hafta sonu dahil | 209 | 199 | Hafta sonu satırları |
| Mesaiye Kalan | COUNT(Merged[İsim]), hafta sonu dahil | 218 | 217 | Hafta sonu satırları |
| Gece Çalışan | Çıkış<06:00 VE (Giriş>20:00 veya 00–06) — aynı gün satırında | 0 | 9 | İlk giriş/son çıkış aynı takvim gününde olduğundan 'Giriş>20:00 ve Çıkış<06:00' pratikte imkânsız → DAX hep ~0 döner |

## 3. Çalışma süresi kovaları

DAX etiketleri ile sınırlar uyuşmuyor: `0-5 Saat` = [0,6), `6-8 Saat` = [6,8), `9-11 Saat` = **[8,11)**, `11+` = [11, 23:59). Uygulamada etiketler sınırlarla aynı yazılır (`config/rules.yaml`).

| Kova | Kişi-gün | Ofise gelenlere oranı |
|---|---|---|
| 6 saatten az | 208 | 12.2% |
| 6–8 saat | 502 | 29.5% |
| 8–11 saat | 878 | 51.6% |
| 11 saat + | 68 | 4.0% |

## 4. Eşik duyarlılığı (iş günleri, ofise gelenlere oran)

Power BI'daki `Gec_Giris_Saatleri`, `Erken_Cikis_Saatleri`, `Mesai_Saatleri` kolonlarının değerleri paylaşılmadı. Aşağıdaki tablo hangi eşiğin hangi oranı verdiğini gösterir; Power BI ekranındaki oranla eşleşen eşik `rules.yaml`'a yazılmalı.

| Eşik | Geç giriş (ilk giriş > eşik) | Erken çıkış (son çıkış < eşik) | Mesai (son çıkış > eşik) |
|---|---|---|---|
| 08:30 | 31.5% |  |  |
| 08:45 | 20.0% |  |  |
| 09:00 | 14.1% |  |  |
| 09:15 | 11.9% |  |  |
| 09:30 | 10.5% |  |  |
| 17:00 |  | 11.7% | 87.1% |
| 17:30 |  | 58.6% | 39.4% |
| 18:00 |  | 75.4% | 23.1% |
| 18:30 |  | 86.1% | 12.8% |
| 19:00 |  | 90.1% | 8.8% |

Ortalama ilk giriş **08:30**, son çıkış **17:28**, net süre **07:52**, ofiste bulunma **09:02**, mola **01:02** (mola yalnız eksik okutması olmayan günlerden).
