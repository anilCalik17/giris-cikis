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

export const minutesToHHMM = (m: number | null | undefined) => {
  if (m == null) return "–";
  const r = Math.round(m);
  return `${String(Math.floor(r / 60)).padStart(2, "0")}:${String(r % 60).padStart(2, "0")}`;
};
