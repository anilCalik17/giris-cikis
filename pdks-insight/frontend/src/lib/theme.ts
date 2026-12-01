/**
 * Renk sistemi — tek kaynak. CSS tarafı src/styles.css içindeki değişkenlerle aynıdır.
 * Kategorik sıra (ofis, uzaktan, seyahat, izin) dataviz doğrulayıcısından geçmiştir:
 *   node validate_palette.js "#1F5FBF,#18A08A,#C9962E,#8A6FD8" --mode light  -> PASS
 * "Kaydı yok" bilinçli olarak nötr gri: verinin yokluğu, bir kategori değil.
 */
export const color = {
  ink: "#0F1B2D",
  ink2: "#5A6577",
  ink3: "#8C96A6",
  rule: "#E3E7ED",
  surface: "#FFFFFF",
  canvas: "#F3F5F8",
  navy: "#16325C",
  accent: "#1F5FBF",
  /** Kıyas işareti (genel ortalama) — mavi dolgulardan ayrışan sıcak ton */
  benchmark: "#D9730D",
  /** Takvimden seçilen günün satırı: yanıp sönme tepesi ve kalıcı seçili tonu (uzaktan yeşilinin açıkları) */
  flash: "rgba(24,160,138,.34)",
  selectedRow: "rgba(24,160,138,.10)",
};

export const statusColor = {
  office: "#1F5FBF",
  remote: "#18A08A",
  travel: "#C9962E",
  leave: "#8A6FD8",
  no_record: "#B8BFCA",
  off: "#EEF1F5",
} as const;

export const statusLabel: Record<keyof typeof statusColor, string> = {
  office: "Ofiste",
  remote: "Uzaktan",
  travel: "Seyahatte",
  leave: "İzinli",
  no_record: "Kaydı yok",
  off: "Tatil / hafta sonu",
};

/**
 * Karşılaştırmada kişi renkleri — seçim sırasına göre sabit (rastgele renk yok).
 * Doğrulanmış kategorik setin aynısı; karşılaştırma sayfasında durum renkleri kullanılmadığı için çakışmaz.
 */
export const personColor = ["#1F5FBF", "#18A08A", "#C9962E", "#8A6FD8"] as const;

/** Sıralı (ordinal) mavi rampa — çalışma süresi kovaları gibi sıralı kategoriler için. */
export const ordinalBlue = ["#84B9F3", "#519CED", "#2370CD", "#0F4A96", "#0B2F63"];

export const echartsBase = {
  textStyle: { fontFamily: "Instrument Sans, system-ui, sans-serif", color: color.ink2 },
  grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
  tooltip: {
    backgroundColor: "#fff",
    borderColor: color.rule,
    borderWidth: 1,
    textStyle: { color: color.ink, fontSize: 12 },
    extraCssText: "box-shadow: 0 6px 24px rgba(15,27,45,.12); border-radius: 8px;",
  },
};

export const axisStyle = {
  axisLine: { lineStyle: { color: color.rule } },
  axisTick: { show: false },
  axisLabel: { color: color.ink3, fontSize: 11 },
  splitLine: { lineStyle: { color: "#EDF0F4" } },
};
