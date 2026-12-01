import { useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useEmployee, useHrAvailable, useRules, useSummary } from "@/api/client";
import type { DayDetail } from "@/api/types";
import { DataTable, ErrorBox, Loading, Panel, Stat, type Column } from "@/components/Blocks";
import { RING_FULL_MINUTES, TimeRing } from "@/components/TimeRing";
import { longDate, netGap, num, pct, shortDate } from "@/lib/format";
import { color, statusColor, statusLabel } from "@/lib/theme";
import { revealRow } from "@/lib/motion";
import { useCompare } from "@/lib/compare";

const WD = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

function Flags({ d }: { d: DayDetail }) {
  const f = [d.late && "Geç", d.early && "Erken", d.overtime && "Mesai", d.night && "Gece", d.missing_swipe && "Eksik okutma"].filter(Boolean);
  return <span className="flags">{f.map((x) => <em key={x as string} className={x === "Eksik okutma" ? "warn" : ""}>{x}</em>)}</span>;
}

function Calendar({ days, start, end, selected, onPick, listed }: {
  days: DayDetail[]; start: string; end: string;
  selected: string | null; onPick: (date: string) => void; listed: Set<string>;
}) {
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const cells = useMemo(() => {
    const out: { date: string; d?: DayDetail; weekend: boolean }[] = [];
    const s = new Date(`${start}T00:00:00`), e = new Date(`${end}T00:00:00`);
    for (let x = new Date(s); x <= e; x.setDate(x.getDate() + 1)) {
      const iso = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
      out.push({ date: iso, d: byDate.get(iso), weekend: x.getDay() === 0 || x.getDay() === 6 });
    }
    return out;
  }, [byDate, start, end]);
  const lead = (new Date(`${start}T00:00:00`).getDay() + 6) % 7;

  return (
    <div className="cal">
      <div className="cal-grid">
        {WD.map((w) => <span key={w} className="cal-wd">{w}</span>)}
        {Array.from({ length: lead }).map((_, i) => <span key={`l${i}`} />)}
        {cells.map(({ date, d, weekend }) => {
          const st = d?.status ?? (weekend ? "off" : "no_record"); // aktif olmayan günler
          const tip = `${longDate(date)} — ${statusLabel[st]}${d?.first_in ? ` · ${d.first_in}–${d.last_out ?? "?"}` : ""}${d?.holiday ? ` · ${d.holiday}` : ""}`;
          return (
            listed.has(date) ? (
              <button key={date} type="button" className={`cal-cell st-${st} ${d?.late ? "is-late" : ""} ${selected === date ? "is-selected" : ""}`}
                title={`${tip} — günlük kayıtlarda göster`} aria-pressed={selected === date} style={{ background: statusColor[st] }}
                onClick={() => onPick(date)}>
                <b>{Number(date.slice(8))}</b>
                {d?.first_in && <small>{d.first_in}</small>}
              </button>
            ) : (
              <span key={date} className={`cal-cell st-${st} ${d?.late ? "is-late" : ""}`} title={tip} style={{ background: statusColor[st] }}>
                <b>{Number(date.slice(8))}</b>
                {d?.first_in && <small>{d.first_in}</small>}
              </span>
            )
          );
        })}
      </div>
      <ul className="cal-legend">
        {(["office", "remote", "travel", "leave", "no_record", "off"] as const).map((k) => (
          <li key={k}><i style={{ background: statusColor[k] }} />{statusLabel[k]}</li>
        ))}
        <li><i className="late-mark" />Geç giriş</li>
      </ul>
    </div>
  );
}

export default function Person() {
  const { id } = useParams();
  const loc = useLocation();
  const navigate = useNavigate();
  // Geldiği sayfaya dön; doğrudan açıldıysa (geçmiş yok) Mesai düzenine
  const back = () => (loc.key !== "default" ? navigate(-1) : navigate({ pathname: "/mesai", search: loc.search }));
  const q = useEmployee(id);
  const hr = useHrAvailable();
  const cmp = useCompare();
  const dailyPanel = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const pick = (date: string) => {
    setPicked(date);
    // Seçim durumu çizildikten sonra kaydır ve vurgula
    requestAnimationFrame(() => { if (dailyPanel.current) void revealRow(dailyPanel.current, date, color.flash, color.selectedRow); });
  };
  const rules = useRules();
  // Kıyas tabanı: aynı dönemde tüm çalışanlar (birim/kişi filtresi olmadan)
  const general = useSummary({ company: [], division: [], department: [], q: undefined });
  if (q.isLoading) return <Loading page />;
  if (q.error) return <ErrorBox error={q.error} />;
  const { profile: p, stats: st, days, period } = q.data!;
  const m = st.metrics;
  const listedDays = days.filter((d) => d.status !== "off");

  const cols: Column<DayDetail>[] = [
    { key: "date", header: "Tarih", render: (d) => <span className="cell-main">{shortDate(d.date)}<small>{d.weekday}{d.holiday ? ` · ${d.holiday}` : ""}</small></span>, sort: (d) => d.date },
    { key: "status", header: "Durum", render: (d) => <span className="status-pill"><i style={{ background: statusColor[d.status] }} />{statusLabel[d.status]}{d.absence_types && d.status !== "office" ? ` · ${d.absence_types}` : ""}</span> },
    { key: "in", header: "İlk giriş", align: "right", render: (d) => d.first_in ?? "–", sort: (d) => d.first_in },
    { key: "out", header: "Son çıkış", align: "right", render: (d) => d.last_out ?? "–", sort: (d) => d.last_out },
    { key: "net", header: "Net", align: "right", render: (d) => d.net ?? "–", sort: (d) => d.net },
    { key: "span", header: "Ofiste", align: "right", render: (d) => d.span ?? "–" },
    { key: "brk", header: "Mola", align: "right", render: (d) => d.break ?? "–" },
    { key: "pairs", header: "Okutmalar", render: (d) => <span className="pairs">{d.pairs.map((x, i) => <span key={i}>{x.in ?? "··"}–{x.out ?? "··"}</span>)}</span> },
    { key: "flags", header: "", render: (d) => <Flags d={d} /> },
  ];

  return (
    <>
      <button type="button" className="back" onClick={back}><span aria-hidden>‹</span> Geri</button>
      <header className="person-head">
        <div>
          <h2>{p.full_name}</h2>
          <p>{hr ? `${p.title} · ${p.department} · ${p.division} · ` : "Ünvan ve birim: HR listesi yüklenmedi · "}Sicil {p.employee_id}</p>
        </div>
        <div className="person-actions">
          <p className="period">{longDate(period.start)} – {longDate(period.end)} · {period.working_days} iş günü</p>
          <button type="button" className={`btn-soft ${cmp.has(p.employee_id) ? "is-on" : ""}`} aria-pressed={cmp.has(p.employee_id)}
            disabled={!cmp.has(p.employee_id) && cmp.full} onClick={() => cmp.toggle(p.employee_id)}>
            {cmp.has(p.employee_id) ? "✓ Karşılaştırmada" : "+ Karşılaştırmaya ekle"}
          </button>
        </div>
      </header>

      {(() => {
        const minDays = rules.data?.min_days_for_reliable_average;
        return minDays != null && m.office.total <= minDays ? (
          <p className="notice" role="status">
            Bu kişinin seçili dönemde <b>{num(m.office.total)}</b> giriş-çıkış günü var ({minDays} veya daha az).
            Ortalamalar henüz oturmadı; giriş-çıkış saatleri ve süreler az sayıda güne dayanıyor.
          </p>
        ) : null;
      })()}

      <div className="stats-row">
        <Stat label="Ofiste" value={<>{num(m.office.total)}<small className="unit">gün</small></>} sub={hr ? pct(m.office.pct) : "oran için HR listesi gerekli"} />
        <Stat label="Uzaktan / izin / seyahat" value={`${num(m.remote.total)} / ${num(m.leave.total)} / ${num(m.travel.total)}`} sub="gün" />
        {hr ? <Stat label="Kaydı yok" value={<>{num(m.no_record.total)}<small className="unit">gün</small></>} tone={m.no_record.total ? "warn" : undefined} sub="iş günü, kayıt bulunamadı" />
          : <Stat label="Kaydı yok" value="–" tone="muted" sub="Kullanılamıyor · HR listesi gerekli" help="İşe giriş/çıkış tarihi olmadan kayıtsız gün hesaplanamaz" />}
        <Stat label="Geç / erken / mesai" value={`${num(m.late.total)} / ${num(m.early.total)} / ${num(m.overtime.total)}`} sub="gün" />
        <Stat label="Ort. giriş – çıkış" value={`${st.times.avg_first_in ?? "–"}–${st.times.avg_last_out ?? "–"}`}
          sub={`günlük mola ${st.times.avg_break ?? "–"}`} />
      </div>

      <Panel title="Ofiste bulunma ve net çalışma"
        note={`Halka kişinin günlük ortalamasıyla dolar (${RING_FULL_MINUTES / 60} saat = tam daire); turuncu işaret aynı dönemde tüm çalışanların ortalaması`}>
        {(() => {
          const g = general.data && !general.data.empty ? general.data : undefined;
          const perPerson = (t: number | undefined) => (g && t != null && g.employees_seen ? t / g.employees_seen : null);
          const gap = netGap(m.missing_swipe, m.office.total, rules.data?.missing_swipe_warn_ratio);
          return (
            <>
              {gap.level !== "none" && (
                <p className={gap.level === "warn" ? "notice" : "notice is-info"} role="status">
                  {gap.level === "warn" ? <b>Net çalışma süresi güvenilir değil. </b> : <b>Net süre kısmen eksik. </b>}
                  {num(gap.days)} ofis gününde eksik okutma (boşluk) var — ofis günlerinin {pct(gap.share)}'i.
                  Bu günlerde girişi veya çıkışı eşleşmeyen okutmalar net süreye katılmadığı için net süre olduğundan kısa görünür;
                  ofiste bulunma süresi (ilk giriş → son çıkış) etkilenmez. Günlük kayıtlarda “Eksik okutma” etiketli günlere bakın.
                </p>
              )}
              <div className="rings">
                <TimeRing label="Net çalışma" fill={color.accent}
                  caveat={gap.level === "warn" ? `${num(gap.days)} günde boşluk · olduğundan kısa` : gap.level === "info" ? `${num(gap.days)} günde boşluk` : undefined}
                  minutes={st.times.avg_net_minutes} benchmark={g?.times.avg_net_minutes ?? null}
                  total={st.times.total_net_minutes} benchmarkTotal={perPerson(g?.times.total_net_minutes)} />
                <TimeRing label="Ofiste bulunma" fill={color.navy}
                  minutes={st.times.avg_span_minutes} benchmark={g?.times.avg_span_minutes ?? null}
                  total={st.times.total_span_minutes} benchmarkTotal={perPerson(g?.times.total_span_minutes)} />
              </div>
              <ul className="ring-legend">
                <li><i style={{ background: color.accent }} />Net çalışma (eşleşen giriş-çıkış çiftleri)</li>
                <li><i style={{ background: color.navy }} />Ofiste bulunma (ilk giriş → son çıkış)</li>
                <li><i style={{ background: color.benchmark }} />Genel ortalama</li>
              </ul>
            </>
          );
        })()}
      </Panel>

      <div className="grid-1-2">
        <Panel title="Takvim">
          {period.start && period.end && <Calendar days={days} start={period.start} end={period.end}
            selected={picked} onPick={pick} listed={new Set(listedDays.map((d) => d.date))} />}
        </Panel>
        <div ref={dailyPanel} className="daily-anchor">
          <Panel title="Günlük kayıtlar" note={picked ? `${longDate(picked)} seçili · eksik okutmalı gün: ${num(m.missing_swipe.total)}` : `Takvimden bir güne tıklayın: liste o günden başlar · eksik okutmalı gün: ${num(m.missing_swipe.total)}`}>
            <DataTable rows={listedDays} columns={cols} rowKey={(d) => d.date} initialSort={{ key: "date", dir: 1 }} dense selectedKey={picked} />
          </Panel>
        </div>
      </div>
    </>
  );
}
