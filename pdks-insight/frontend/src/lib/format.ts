import type { Metric, Mode } from "@/api/types";

const nf = new Intl.NumberFormat("tr-TR");
const nf1 = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });

export const num = (v: number | null | undefined) => (v == null ? "–" : nf.format(v));
export const num1 = (v: number | null | undefined) => (v == null ? "–" : nf1.format(v));
export const pct = (v: number | null | undefined, digits = 0) =>
  v == null ? "–" : `%${(v * 100).toLocaleString("tr-TR", { maximumFractionDigits: digits, minimumFractionDigits: digits })}`;

export const metricValue = (m: Metric | undefined, mode: Mode) =>
  m == null ? "–" : mode === "total" ? num(m.total) : num(Math.round(m.average));

export const modeNoun = (mode: Mode) => (mode === "total" ? "kişi-gün" : "kişi / gün");

const months = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
export function shortDate(iso: string) {
  const [, m, d] = iso.split("-");
  return `${Number(d)} ${months[Number(m) - 1]}`;
}
export function longDate(iso: string | null | undefined) {
  if (!iso) return "–";
  const [y, m, d] = iso.split("-");
  return `${Number(d)} ${months[Number(m) - 1]} ${y}`;
}

/**
 * Net süre boşluk kontrolü: eksik okutmalı (eşleşmeyen giriş/çıkış) günlerde net süre kısa çıkar.
 * level: "none" boşluk yok · "info" var ama eşiğin altında · "warn" eşik ve üstü (net süre güvenilir değil)
 */
export function netGap(m: Pick<Metric, "total"> & { pct_of_present?: number }, office: number, warnRatio: number | undefined) {
  const days = m.total;
  const share = office ? days / office : 0;
  const level: "none" | "info" | "warn" = days === 0 ? "none" : warnRatio != null && share >= warnRatio ? "warn" : "info";
  return { days, share, level };
}

/** Uzun süreler için: 12345 dk -> "205 sa 45 dk" */
export const hoursLabel = (m: number | null | undefined) => {
  if (m == null) return "–";
  const r = Math.round(m);
  return `${nf.format(Math.floor(r / 60))} sa ${String(r % 60).padStart(2, "0")} dk`;
};

export const minutesToHHMM = (m: number | null | undefined) => {
  if (m == null) return "–";
  const r = Math.round(m);
  return `${String(Math.floor(r / 60)).padStart(2, "0")}:${String(r % 60).padStart(2, "0")}`;
};

/** Arama anahtarı: Türkçe küçük harf + aksan katlama ("ANIL TOPALOĞLU" ~ "anil topaloglu"); backend tr_lower ile aynı kural. */
const FOLD: Record<string, string> = { ı: "i", ğ: "g", ü: "u", ş: "s", ö: "o", ç: "c", â: "a", î: "i", û: "u" };
export const searchKey = (s: string) =>
  s.replace(/İ/g, "i").replace(/I/g, "ı").toLocaleLowerCase("tr-TR")
    .replace(/[ığüşöçâîû]/g, (c) => FOLD[c] ?? c).split(/\s+/).filter(Boolean).join(" ");
