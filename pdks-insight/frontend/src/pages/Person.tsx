import { useMemo } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useEmployee, useHrAvailable, useRules, useSummary } from "@/api/client";
import type { DayDetail } from "@/api/types";
import { DataTable, ErrorBox, Loading, Panel, Stat, type Column } from "@/components/Blocks";
import { RING_FULL_MINUTES, TimeRing } from "@/components/TimeRing";
import { hoursLabel, longDate, num, pct, shortDate } from "@/lib/format";
import { color, statusColor, statusLabel } from "@/lib/theme";

const WD = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

function Flags({ d }: { d: DayDetail }) {
  const f = [d.late && "Geç", d.early && "Erken", d.overtime && "Mesai", d.night && "Gece", d.missing_swipe && "Eksik okutma"].filter(Boolean);
  return <span className="flags">{f.map((x) => <em key={x as string} className={x === "Eksik okutma" ? "warn" : ""}>{x}</em>)}</span>;
}

function Calendar({ days, start, end }: { days: DayDetail[]; start: string; end: string }) {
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
            <span key={date} className={`cal-cell st-${st} ${d?.late ? "is-late" : ""}`} title={tip} style={{ background: statusColor[st] }}>
              <b>{Number(date.slice(8))}</b>
              {d?.first_in && <small>{d.first_in}</small>}
            </span>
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
  const q = useEmployee(id);
  const hr = useHrAvailable();
  const rules = useRules();
  // Kıyas tabanı: aynı dönemde tüm çalışanlar (birim/kişi filtresi olmadan)
  const general = useSummary({ company: [], division: [], department: [], q: undefined });
  if (q.isLoading) return <Loading />;
  if (q.error) return <ErrorBox error={q.error} />;
  const { profile: p, stats: st, days, period } = q.data!;
  const m = st.metrics;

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
      <Link className="back" to={{ pathname: "/birimler", search: loc.search }}>Birimlere dön</Link>
      <header className="person-head">
        <div>
          <h2>{p.full_name}</h2>
          <p>{hr ? `${p.title} · ${p.department} · ${p.division} · ` : "Ünvan ve birim: HR listesi yüklenmedi · "}Sicil {p.employee_id}</p>
        </div>
        <p className="period">{longDate(period.start)} – {longDate(period.end)} · {period.working_days} iş günü</p>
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
        <Stat label="Ofiste" value={`${num(m.office.total)} gün`} sub={hr ? pct(m.office.pct) : "oran kullanılamıyor (HR listesi yok)"} />
        <Stat label="Uzaktan / İzin / Seyahat" value={`${num(m.remote.total)} / ${num(m.leave.total)} / ${num(m.travel.total)}`} sub="gün" />
        {hr ? <Stat label="Kaydı yok" value={`${num(m.no_record.total)} gün`} tone={m.no_record.total ? "warn" : undefined} sub="iş günü, kayıt bulunamadı" />
          : <Stat label="Kaydı yok" value="–" tone="muted" sub="Hizmet şu an kullanılamıyor: işe giriş/çıkış tarihi için HR listesi gerekli" />}
        <Stat label="Geç / erken / mesai" value={`${num(m.late.total)} / ${num(m.early.total)} / ${num(m.overtime.total)}`} sub="gün" />
        <Stat label="Ort. giriş – çıkış" value={`${st.times.avg_first_in ?? "–"} – ${st.times.avg_last_out ?? "–"}`}
          sub={`günlük net ${st.times.avg_net ?? "–"} · ofiste ${st.times.avg_span ?? "–"} · mola ${st.times.avg_break ?? "–"}`} />
        <Stat label="Toplam net çalışma" value={hoursLabel(st.times.total_net_minutes)} sub="eşleşen giriş-çıkış çiftleri, iş günleri" />
        <Stat label="Toplam ofiste bulunma" value={hoursLabel(st.times.total_span_minutes)} sub="ilk giriş → son çıkış, molalar dahil" />
      </div>

      <Panel title="Ofiste bulunma ve net çalışma"
        note={`Halka kişinin günlük ortalamasıyla dolar (${RING_FULL_MINUTES / 60} saat = tam daire); turuncu işaret aynı dönemde tüm çalışanların ortalaması`}>
        {(() => {
          const g = general.data && !general.data.empty ? general.data : undefined;
          const perPerson = (t: number | undefined) => (g && t != null && g.employees_seen ? t / g.employees_seen : null);
          return (
            <>
              <div className="rings">
                <TimeRing label="Net çalışma" fill={color.accent}
                  minutes={st.times.avg_net_minutes} benchmark={g?.times.avg_net_minutes ?? null}
                  total={st.times.total_net_minutes} benchmarkTotal={perPerson(g?.times.total_net_minutes)} />
                <TimeRing label="Toplam ofiste bulunma" fill={color.navy}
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
          {period.start && period.end && <Calendar days={days} start={period.start} end={period.end} />}
        </Panel>
        <Panel title="Günlük kayıtlar" note={`Eksik okutmalı gün: ${num(m.missing_swipe.total)}`}>
          <DataTable rows={days.filter((d) => d.status !== "off")} columns={cols} rowKey={(d) => d.date} initialSort={{ key: "date", dir: 1 }} dense />
        </Panel>
      </div>
    </>
  );
}
