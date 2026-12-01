import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useBreakdown, useHrAvailable, useRules, useSummary } from "@/api/client";
import type { BreakdownRow } from "@/api/types";
import { useFilters } from "@/lib/filters";
import { minutesToHHMM, netGap, num, pct } from "@/lib/format";
import { color } from "@/lib/theme";
import { RING_FULL_MINUTES } from "./TimeRing";
import { KEYBOARD_INSTANT } from "@/lib/motion";
import { useCompare } from "@/lib/compare";

const MAX_CARDS = 6;

/** Kart içi küçük halka: günlük ortalama net süre; turuncu çentik genel ortalama. */
function MiniRing({ value, bench }: { value: number | null; bench: number | null }) {
  const S = 46, W = 5, R = (S - W) / 2, C = 2 * Math.PI * R;
  const f = (m: number) => Math.min(Math.max(m / RING_FULL_MINUTES, 0), 1);
  const [shown, setShown] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setShown(value ?? 0)); return () => cancelAnimationFrame(id); }, [value]);
  const a = bench != null ? (f(bench) * 360 - 90) * (Math.PI / 180) : null;
  return (
    <svg width={S} height={S} viewBox={`0 0 ${S} ${S}`} aria-hidden className="mini-ring">
      <circle cx={S / 2} cy={S / 2} r={R} fill="none" stroke={color.rule} strokeWidth={W} />
      <circle cx={S / 2} cy={S / 2} r={R} fill="none" stroke={color.accent} strokeWidth={W} strokeLinecap="round"
        strokeDasharray={C} strokeDashoffset={C * (1 - f(shown))} transform={`rotate(-90 ${S / 2} ${S / 2})`} className="ring-arc" />
      {a != null && <line x1={S / 2 + (R - 5) * Math.cos(a)} y1={S / 2 + (R - 5) * Math.sin(a)}
        x2={S / 2 + (R + 5) * Math.cos(a)} y2={S / 2 + (R + 5) * Math.sin(a)} stroke={color.benchmark} strokeWidth={2.5} strokeLinecap="round" />}
    </svg>
  );
}

/**
 * Arama aktifken her sayfanın en üstünde: kimin bulunduğunu, özet değerlerini ve
 * sayfadaki kişi tablosuna inme kısayolunu gösterir. Tablo sayfanın altında kalsa da arama görünür olur.
 */
export function SearchSpotlight() {
  const { state, set, go } = useFilters();
  const loc = useLocation();
  const hr = useHrAvailable();
  const rules = useRules();
  // Şerit kapanırken (arama temizlendi / kişi sayfasına geçildi) son sonuçlarla birlikte yumuşakça katlanır
  const visible = !!state.q && !loc.pathname.startsWith("/kisi") && !loc.pathname.startsWith("/karsilastir");
  const lastQ = useRef<string | null>(null);
  if (visible) lastQ.current = state.q!;
  const shownQ = visible ? state.q! : lastQ.current;
  const cmp = useCompare();
  const people = useBreakdown("employee", { q: shownQ ?? undefined }, !!shownQ);
  const general = useSummary({ company: [], division: [], department: [], q: undefined });
  const [hasTable, setHasTable] = useState(false);
  // Esc ile temizlenince şerit katlanma animasyonu olmadan anında kapanır
  const [instant, setInstant] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = () => { setInstant(true); clearTimeout(t); t = setTimeout(() => setInstant(false), 300); };
    window.addEventListener(KEYBOARD_INSTANT, on);
    return () => { window.removeEventListener(KEYBOARD_INSTANT, on); clearTimeout(t); };
  }, []);

  // Sayfada kişi tablosu var mı? (sayfa içerikleri yüklendikten sonra kontrol)
  useEffect(() => {
    const t = setTimeout(() => setHasTable(!!document.getElementById("kisiler")), 150);
    return () => clearTimeout(t);
  }, [loc.pathname, state.q, people.data]);

  if (!shownQ) return null; // hiç arama yapılmadı

  // Yeni arama sonucu gelene kadar önceki aramanın (başka kişilerin) kartlarını gösterme
  const searching = people.isPlaceholderData || (people.isFetching && !people.data);
  const rows: BreakdownRow[] = searching ? [] : people.data?.rows ?? [];
  const minDays = rules.data?.min_days_for_reliable_average;
  const bench = general.data && !general.data.empty ? general.data.times.avg_net_minutes : null;
  const sorted = [...rows].sort((a, b) => b.metrics.office.total - a.metrics.office.total);

  const jump = () => {
    const el = document.getElementById("kisiler");
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "start" });
    el.classList.remove("flash");
    void el.offsetWidth; // animasyonu yeniden başlat
    el.classList.add("flash");
  };

  return (
    <div className={`spotlight-wrap ${visible ? "is-open" : ""} ${instant ? "is-instant" : ""}`} aria-hidden={!visible}
      {...({ inert: visible ? undefined : "" } as object) /* React 18 tiplerinde yok; kapanırken odaklanmayı engeller */}>
    <div className="spotlight-clip">
    <section className="spotlight" aria-live="polite" aria-label="Arama sonuçları">
      <header className="spotlight-head">
        <div>
          <span className="spotlight-q">“{shownQ}”</span>
          <span className="spotlight-count">
            {searching ? "aranıyor…" : rows.length === 0 ? "eşleşen kişi yok" : `${num(rows.length)} kişi bulundu · sayfadaki tüm göstergeler bu kişilere göre`}
          </span>
        </div>
        <div className="spotlight-actions">
          {hasTable && rows.length > 0 && <button type="button" className="btn-soft" onClick={jump}>Sayfadaki tabloya in ↓</button>}
          <button type="button" className="link" onClick={() => set({ q: undefined })}>Aramayı temizle ✕</button>
        </div>
      </header>
      {rows.length > 0 && (
        <ul className="spotlight-cards">
          {sorted.slice(0, MAX_CARDS).map((r) => {
            const few = minDays != null && r.metrics.office.total <= minDays;
            const gap = netGap(r.metrics.missing_swipe, r.metrics.office.total, rules.data?.missing_swipe_warn_ratio);
            return (
              <li key={r.employee_id} className="pcard-item">
                <button type="button" className="pcard" onClick={() => go(`/kisi/${r.employee_id}`, { q: undefined })}
                  title={`${r.full_name} — kişi detayını aç`}>
                  <MiniRing value={r.times.avg_net_minutes} bench={bench} />
                  <span className="pcard-body">
                    <b>{r.full_name}</b>
                    <small>Sicil {r.employee_id}{hr && r.department ? ` · ${r.department}` : ""}</small>
                    <span className="pcard-stats">
                      <span><em>{num(r.metrics.office.total)}</em> ofis günü</span>
                      <span>net <em>{minutesToHHMM(r.times.avg_net_minutes)}</em></span>
                      <span><em>{r.times.avg_first_in ?? "–"}</em>–<em>{r.times.avg_last_out ?? "–"}</em></span>
                    </span>
                    {r.metrics.office.total === 0 ? <span className="tag-warn">Dönemde giriş-çıkış yok</span>
                      : few && <span className="tag-warn">{minDays} veya daha az gün · ortalama oturmadı</span>}
                    {gap.level === "warn" && <span className="tag-warn">{num(gap.days)} günde eksik okutma ({pct(gap.share)}) · net süre kısa</span>}
                  </span>
                </button>
                <button type="button" className={`pcard-cmp ${cmp.has(r.employee_id!) ? "on" : ""}`} aria-pressed={cmp.has(r.employee_id!)}
                  disabled={!cmp.has(r.employee_id!) && cmp.full} onClick={() => cmp.toggle(r.employee_id!)}
                  aria-label={cmp.has(r.employee_id!) ? `${r.full_name} karşılaştırmadan çıkar` : `${r.full_name} karşılaştırmaya ekle`}
                  title={!cmp.has(r.employee_id!) && cmp.full ? `En fazla ${cmp.max} kişi` : cmp.has(r.employee_id!) ? "Karşılaştırmadan çıkar" : "Karşılaştırmaya ekle"}>
                  <span aria-hidden>{cmp.has(r.employee_id!) ? "✓" : "+"}</span>
                </button>
              </li>
            );
          })}
          {rows.length > MAX_CARDS && <li className="pcard-more">+{rows.length - MAX_CARDS} kişi daha — aramayı daraltın</li>}
        </ul>
      )}
    </section>
    </div>
    </div>
  );
}
