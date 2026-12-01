import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Metric, Mode, Summary } from "@/api/types";
import { metricValue, modeNoun, num, pct } from "@/lib/format";
import { statusColor, statusLabel } from "@/lib/theme";

/* ------------------------------------------------------------------ */
export function Panel({ title, note, actions, children, className = "", id }: {
  title: string; note?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; id?: string;
}) {
  return (
    <section className={`panel ${className}`} id={id}>
      <header className="panel-head">
        <div>
          <h2>{title}</h2>
          {note && <p className="panel-note">{note}</p>}
        </div>
        {actions}
      </header>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/** Sayfanın ana görseli: personel-günlerin durumlara dağılımı tek bir şeritte. */
const STRIP: (keyof typeof statusColor)[] = ["office", "remote", "travel", "leave", "no_record"];

export function StatusStrip({ s, mode }: { s: Summary; mode: Mode }) {
  const [hover, setHover] = useState<string | null>(null);
  const segs = STRIP.map((k) => ({ k, m: s.metrics[k as keyof Summary["metrics"]] as Metric }));
  return (
    <div className="strip">
      <div className="strip-headline">
        <div className="strip-big">
          <span className="strip-num">{pct(s.metrics.office.pct)}</span>
          <span className="strip-cap">ofiste</span>
        </div>
        <p className="strip-sub">
          {num(Math.round(s.headcount))} çalışanın {s.period.working_days} iş günündeki durumu
          {mode === "average" ? " — günlük ortalama" : " — dönem toplamı (kişi-gün)"}
        </p>
      </div>
      <div className="strip-bar" role="img"
        aria-label={segs.map((x) => `${statusLabel[x.k]} ${pct(x.m.pct)}`).join(", ")}>
        {segs.filter((x) => x.m.pct > 0).map((x) => (
          <div key={x.k} className={`strip-seg ${hover && hover !== x.k ? "dim" : ""}`}
            style={{ flexGrow: x.m.pct, background: statusColor[x.k] }}
            onMouseEnter={() => setHover(x.k)} onMouseLeave={() => setHover(null)}
            title={`${statusLabel[x.k]}: ${metricValue(x.m, mode)} ${modeNoun(mode)} (${pct(x.m.pct, 1)})`} />
        ))}
      </div>
      <dl className="strip-legend">
        {segs.map((x) => (
          <div key={x.k} className={`strip-item ${hover && hover !== x.k ? "dim" : ""}`}
            onMouseEnter={() => setHover(x.k)} onMouseLeave={() => setHover(null)}>
            <dt><i style={{ background: statusColor[x.k] }} />{statusLabel[x.k]}</dt>
            <dd><strong>{metricValue(x.m, mode)}</strong><span>{pct(x.m.pct)}</span></dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* ------------------------------------------------------------------ */
export function Stat({ label, value, sub, tone, help }: {
  label: string; value: ReactNode; sub?: ReactNode; tone?: "warn" | "muted"; help?: string;
}) {
  return (
    <div className={`stat ${tone ?? ""}`} title={help}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {sub && <span className="stat-sub">{sub}</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
export interface BarRow { key: string; label: string; hint?: string; value: number; display: string; sub?: string }

/** HTML yatay sıralı çubuklar — uzun Türkçe birim adları için grafik kütüphanesinden daha okunaklı. */
export function RankedBars({ rows, color, onSelect, max }: {
  rows: BarRow[]; color: string; onSelect?: (key: string) => void; max?: number;
}) {
  const top = max ?? Math.max(...rows.map((r) => r.value), 0.0001);
  if (!rows.length) return <p className="empty">Seçili filtrede veri yok.</p>;
  return (
    <ol className="rbars">
      {rows.map((r) => (
        <li key={r.key}>
          <button type="button" className="rbar" disabled={!onSelect} onClick={() => onSelect?.(r.key)}
            title={`${r.label}: ${r.display}${r.sub ? ` — ${r.sub}` : ""}`}>
            <span className="rbar-label">{r.label}{r.hint && <small>{r.hint}</small>}</span>
            <span className="rbar-track"><span className="rbar-fill" style={{ width: `${(r.value / top) * 100}%`, background: color }} /></span>
            <span className="rbar-value">{r.display}{r.sub && <small>{r.sub}</small>}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ */
export interface Column<T> {
  key: string;
  header: string;
  render: (r: T) => ReactNode;
  sort?: (r: T) => number | string | null;
  align?: "left" | "right";
  width?: number | string;
}

export function DataTable<T>({ rows, columns, rowKey, onRowClick, initialSort, dense, selectedKey }: {
  rows: T[]; columns: Column<T>[]; rowKey: (r: T) => string; onRowClick?: (r: T) => void;
  initialSort?: { key: string; dir: 1 | -1 }; dense?: boolean;
  /** Seçili satır (ör. takvimden seçilen gün) kalıcı hafif vurgu alır */
  selectedKey?: string | null;
}) {
  const [sort, setSort] = useState(initialSort);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    return [...rows].sort((a, b) => {
      const x = col.sort!(a), y = col.sort!(b);
      if (x == null) return 1;
      if (y == null) return -1;
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [rows, sort, columns]);

  return (
    <div className="table-wrap">
      <table className={`dt ${dense ? "dense" : ""}`}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} style={{ width: c.width, textAlign: c.align ?? "left" }}
                aria-sort={sort?.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : undefined}>
                {c.sort ? (
                  <button type="button" onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key ? (s.dir === 1 ? -1 : 1) : -1 }))}>
                    {c.header}<span className="sort-ind">{sort?.key === c.key ? (sort.dir === 1 ? "▲" : "▼") : ""}</span>
                  </button>
                ) : c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={rowKey(r)} data-row-key={rowKey(r)} className={`${onRowClick ? "clickable" : ""} ${selectedKey === rowKey(r) ? "is-selected" : ""}`} onClick={() => onRowClick?.(r)}
              tabIndex={onRowClick ? 0 : undefined} onKeyDown={(e) => { if (e.key === "Enter") onRowClick?.(r); }}>
              {columns.map((c) => <td key={c.key} style={{ textAlign: c.align ?? "left" }}>{c.render(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {sorted.length === 0 && <p className="empty">Seçili filtrede kayıt yok.</p>}
    </div>
  );
}

/** Gerekli veri kaynağı bağlı olmadığında alan yerine gösterilir; kaynak eklenince kendiliğinden kalkar. */
export function Unavailable({ what = "Bu alan", compact }: { what?: string; compact?: boolean }) {
  return (
    <div className={`unavailable ${compact ? "compact" : ""}`} role="status">
      <strong>Hizmet şu an kullanılamıyor</strong>
      {!compact && (
        <span>
          {what} HR listesine dayanıyor. <code>data/reference/hr_master.xlsx</code> yüklendiğinde otomatik açılır.
        </span>
      )}
    </div>
  );
}

/**
 * Yükleme iskeleti: gerçek düzenin ana hatları. `page` -> kart satırı + paneller; aksi halde panel içi satırlar.
 * Hareket: yavaş parıltı (az hareket tercihinde durağan).
 */
export const SKELETON_DONE = "pdks:skeleton-done";

export function Loading({ page }: { page?: boolean }) {
  // Sayfa iskeleti kalkınca Layout içeriği kısa bir solmayla getirir
  useEffect(() => (page ? () => { window.dispatchEvent(new Event(SKELETON_DONE)); } : undefined), [page]);
  if (!page) {
    return (
      <div className="skeleton-rows" aria-busy="true" aria-label="Veriler hesaplanıyor">
        {Array.from({ length: 5 }).map((_, i) => <span key={i} className="sk sk-line" style={{ width: `${92 - i * 9}%` }} />)}
      </div>
    );
  }
  return (
    <div className="skeleton" aria-busy="true" aria-label="Veriler hesaplanıyor">
      <div className="sk-stats">{Array.from({ length: 4 }).map((_, i) => (
        <div key={i}><span className="sk sk-label" /><span className="sk sk-value" /></div>
      ))}</div>
      <div className="sk-panels">
        <div className="sk-panel"><span className="sk sk-title" /><span className="sk sk-block" /></div>
        <div className="sk-panel"><span className="sk sk-title" /><span className="sk sk-block" /></div>
      </div>
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  return (
    <div className="error-box" role="alert">
      <strong>Veri alınamadı.</strong> {String((error as Error)?.message ?? error)}
      <p>Backend çalışıyor mu? <code>uvicorn app.main:app --reload</code> (backend/ klasöründe)</p>
    </div>
  );
}
