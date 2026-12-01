import { useMemo } from "react";
import { useBreakdown, useHrAvailable, useRules, useSummary, useTrend } from "@/api/client";
import type { BreakdownRow } from "@/api/types";
import { Chart } from "@/components/Chart";
import { DataTable, ErrorBox, Loading, Panel, Stat, Unavailable, type Column } from "@/components/Blocks";
import { useFilters } from "@/lib/filters";
import { metricValue, modeNoun, num, pct, shortDate } from "@/lib/format";
import { axisStyle, color } from "@/lib/theme";

const hhmm = (s: string | null) => s ?? "–";
const toMin = (s: string | null) => (s ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : null);

export default function Discipline() {
  const { state, go } = useFilters();
  const s = useSummary();
  const t = useTrend();
  const rules = useRules();
  const hr = useHrAvailable();
  const depts = useBreakdown("department", {}, hr);
  const people = useBreakdown("employee");

  const trendOpt = useMemo(() => {
    const rows = (t.data?.rows ?? []).filter((r) => r.is_workday && r.present > 0);
    return {
      tooltip: { trigger: "axis", formatter: (p: { dataIndex: number }[]) => {
        const r = rows[p[0].dataIndex];
        return `<b>${shortDate(r.date)}</b><br/>Geç giriş ${num(r.late)} kişi (${pct(r.late_rate)})<br/>Erken çıkış ${num(r.early)} · Mesai ${num(r.overtime)}`;
      } },
      xAxis: { type: "category", data: rows.map((r) => shortDate(r.date)), boundaryGap: false, ...axisStyle, splitLine: { show: false } },
      yAxis: { type: "value", min: 0, ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (v: number) => pct(v) } },
      series: [{ type: "line", data: rows.map((r) => r.late_rate), symbol: "circle", symbolSize: 6, showSymbol: false,
        lineStyle: { width: 2, color: color.accent }, itemStyle: { color: color.accent } }],
    };
  }, [t.data]);

  if (s.isLoading) return <Loading page />;
  if (s.error) return <ErrorBox error={s.error} />;
  const m = s.data!.metrics;
  const th = rules.data?.thresholds;
  const times = s.data!.times;

  const deptCols: Column<BreakdownRow>[] = [
    { key: "department", header: "Bölüm", render: (r) => <span className="cell-main">{r.department}<small>{r.division}</small></span>, sort: (r) => r.department ?? "" },
    { key: "hc", header: "Kişi", align: "right", render: (r) => num(Math.round(r.headcount)), sort: (r) => r.headcount },
    { key: "in", header: "Ort. giriş", align: "right", render: (r) => hhmm(r.times.avg_first_in), sort: (r) => toMin(r.times.avg_first_in) },
    { key: "out", header: "Ort. çıkış", align: "right", render: (r) => hhmm(r.times.avg_last_out), sort: (r) => toMin(r.times.avg_last_out) },
    { key: "net", header: "Net süre", align: "right", render: (r) => hhmm(r.times.avg_net), sort: (r) => toMin(r.times.avg_net) },
    { key: "span", header: "Ofiste", align: "right", render: (r) => hhmm(r.times.avg_span), sort: (r) => toMin(r.times.avg_span) },
    { key: "brk", header: "Mola", align: "right", render: (r) => hhmm(r.times.avg_break), sort: (r) => toMin(r.times.avg_break) },
    { key: "late", header: "Geç giriş", align: "right", render: (r) => pct(r.metrics.late.pct_of_present), sort: (r) => r.metrics.late.pct_of_present ?? 0 },
    { key: "early", header: "Erken çıkış", align: "right", render: (r) => pct(r.metrics.early.pct_of_present), sort: (r) => r.metrics.early.pct_of_present ?? 0 },
    { key: "ot", header: "Mesai", align: "right", render: (r) => pct(r.metrics.overtime.pct_of_present), sort: (r) => r.metrics.overtime.pct_of_present ?? 0 },
  ];

  // Az veriye dayanan ortalamalar: aramada kişi bazında uyarılır (eşik rules.yaml)
  const minDays = rules.data?.min_days_for_reliable_average;
  const fewDays = state.q && minDays != null
    ? (people.data?.rows ?? []).filter((r) => r.metrics.office.total > 0 && r.metrics.office.total <= minDays)
    : [];
  const personCols: Column<BreakdownRow>[] = [
    { key: "name", header: "Çalışan", render: (r) => <span className="cell-main">{r.full_name}
      {state.q && minDays != null && r.metrics.office.total <= minDays && <em className="tag-warn" title="Ortalama henüz oturmadı">{minDays} veya daha az giriş-çıkış günü</em>}<small>{hr ? `${r.department} · ` : ""}{r.employee_id}</small></span>, sort: (r) => r.full_name ?? "" },
    { key: "days", header: "Ofis günü", align: "right", render: (r) => num(r.metrics.office.total), sort: (r) => r.metrics.office.total },
    { key: "in", header: "Ort. giriş", align: "right", render: (r) => hhmm(r.times.avg_first_in), sort: (r) => toMin(r.times.avg_first_in) },
    { key: "out", header: "Ort. çıkış", align: "right", render: (r) => hhmm(r.times.avg_last_out), sort: (r) => toMin(r.times.avg_last_out) },
    { key: "late", header: "Geç giriş", align: "right", render: (r) => <>{num(r.metrics.late.total)} <small className="muted">gün</small></>, sort: (r) => r.metrics.late.total },
    { key: "early", header: "Erken çıkış", align: "right", render: (r) => <>{num(r.metrics.early.total)} <small className="muted">gün</small></>, sort: (r) => r.metrics.early.total },
    { key: "ot", header: "Mesai", align: "right", render: (r) => <>{num(r.metrics.overtime.total)} <small className="muted">gün</small></>, sort: (r) => r.metrics.overtime.total },
    { key: "miss", header: "Eksik okutma", align: "right", render: (r) => num(r.metrics.missing_swipe.total), sort: (r) => r.metrics.missing_swipe.total },
  ];

  const unit = state.mode === "total" ? "kişi-gün" : "kişi / gün ort.";
  return (
    <>
      <div className="stats-row">
        <Stat label="Geç giriş" value={metricValue(m.late, state.mode)} sub={<>{unit} · ofise gelenlerin <b>{pct(m.late.pct_of_present)}</b>'i</>}
          help={th ? `İlk giriş ${th.late_after} sonrası` : undefined} />
        <Stat label="Erken çıkış" value={metricValue(m.early, state.mode)} sub={<>{unit} · <b>{pct(m.early.pct_of_present)}</b></>}
          help={th ? `Son çıkış ${th.early_before} öncesi` : undefined} />
        <Stat label="Mesaiye kalan" value={metricValue(m.overtime, state.mode)} sub={<>{unit} · <b>{pct(m.overtime.pct_of_present)}</b></>}
          help={th ? `Son çıkış ${th.overtime_after} sonrası` : undefined} />
        <Stat label="Gece çalışması" value={metricValue(m.night, state.mode)} sub={<>{unit} · <b>{pct(m.night.pct_of_present, 1)}</b></>}
          help={th ? `${th.night_start}–${th.night_end} arası okutma` : undefined} tone="muted" />
      </div>
      {th && (
        <p className="rule-line">
          Kurallar: geç giriş {th.late_after} sonrası · erken çıkış {th.early_before} öncesi · mesai {th.overtime_after} sonrası.
          Oranlar ofise gelinen günler üzerinden; {modeNoun(state.mode)} cinsinden.
        </p>
      )}

      <div className="times-band" aria-label="Ortalama saatler">
        {[["Ortalama ilk giriş", times.avg_first_in], ["Ortalama son çıkış", times.avg_last_out], ["Net çalışma", times.avg_net],
          ["Ofiste bulunma", times.avg_span], ["Mola", times.avg_break]].map(([l, v]) => (
          <div key={l}><span>{l}</span><strong>{v ?? "–"}</strong></div>
        ))}
      </div>

      <Panel title="Günlük geç giriş oranı" note="Ofise gelenler içinde ilk girişi eşikten sonra olanlar">
        <Chart option={trendOpt} height={220} ariaLabel="Günlük geç giriş oranı" />
      </Panel>

      <Panel title="Bölümler" note={hr ? "Satıra tıklayın: bölüm filtrelenir" : undefined}>
        {!hr ? <Unavailable what="Bölüm kırılımı" /> : depts.data ? (
          <DataTable rows={depts.data.rows} columns={deptCols} rowKey={(r) => `${r.division}|${r.department}`}
            initialSort={{ key: "late", dir: -1 }} onRowClick={(r) => go("/mesai", { department: [r.department!] })} />
        ) : <Loading />}
      </Panel>

      <Panel id="kisiler" title="Kişiler" note="Satıra tıklayın: günlük giriş-çıkış detayı açılır">
        {state.q && minDays != null && fewDays.length > 0 && (
          <p className="notice" role="status">
            {fewDays.length === 1 ? <b>{fewDays[0].full_name}</b> : <b>{fewDays.length} kişinin</b>}
            {fewDays.length === 1 ? " için" : ""} seçili dönemde {minDays} veya daha az giriş-çıkış günü var
            {fewDays.length > 1 ? ` (${fewDays.map((r) => r.full_name).join(", ")})` : ""}.
            Ortalamalar henüz oturmadı; değerler az sayıda güne dayanıyor.
          </p>
        )}
        {people.data ? (
          <DataTable rows={people.data.rows.filter((r) => r.metrics.office.total > 0)} columns={personCols} rowKey={(r) => r.employee_id!}
            initialSort={{ key: "late", dir: -1 }} dense onRowClick={(r) => go(`/kisi/${r.employee_id}`)} />
        ) : <Loading />}
      </Panel>
    </>
  );
}
