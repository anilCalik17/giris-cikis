import { useMemo } from "react";
import { useBreakdown, useHrAvailable, useRules, useSummary, useTrend } from "@/api/client";
import { Chart } from "@/components/Chart";
import type { BreakdownRow } from "@/api/types";
import { DataTable, ErrorBox, Loading, Panel, RankedBars, Unavailable, type Column } from "@/components/Blocks";
import { useFilters } from "@/lib/filters";
import { hoursLabel, metricValue, minutesToHHMM, modeNoun, netGap, num, pct, shortDate } from "@/lib/format";
import { axisStyle, color, ordinalBlue } from "@/lib/theme";

export default function WorkHours() {
  const { state, go } = useFilters();
  const s = useSummary();
  const t = useTrend();
  const rules = useRules();
  const hr = useHrAvailable();
  const depts = useBreakdown("department", {}, hr);
  const people = useBreakdown("employee");

  const buckets = s.data?.work_hours ?? [];
  const bucketOpt = useMemo(() => ({
    grid: { left: 8, right: 8, top: 40, bottom: 8, containLabel: true },
    tooltip: { trigger: "item", formatter: (p: { dataIndex: number }) => {
      const b = buckets[p.dataIndex];
      return `<b>${b.label}</b><br/>${metricValue(b, state.mode)} ${modeNoun(state.mode)}<br/>Ofise gelenlerin ${pct(b.pct_of_present, 1)}'i`;
    } },
    xAxis: { type: "category", data: buckets.map((b) => b.label), ...axisStyle, axisLabel: { ...axisStyle.axisLabel, color: color.ink2, fontSize: 12 } },
    yAxis: { type: "value", show: false },
    series: [{
      type: "bar", barWidth: "52%",
      data: buckets.map((b, i) => ({ value: state.mode === "total" ? b.total : b.average, itemStyle: { color: ordinalBlue[i + 1] ?? ordinalBlue[0], borderRadius: [4, 4, 0, 0] } })),
      label: { show: true, position: "top", color: color.ink, fontSize: 13, fontWeight: 600,
        formatter: (p: { dataIndex: number }) => `${metricValue(buckets[p.dataIndex], state.mode)}  {m|${pct(buckets[p.dataIndex].pct_of_present)}}`,
        rich: { m: { color: color.ink3, fontWeight: 400, fontSize: 12 } } },
    }],
  }), [buckets, state.mode]);

  const trendOpt = useMemo(() => {
    const rows = (t.data?.rows ?? []).filter((r) => r.is_workday);
    const bks = t.data?.buckets ?? [];
    return {
      legend: { top: 0, left: 0, icon: "roundRect", itemWidth: 12, itemHeight: 4, textStyle: { color: color.ink2 } },
      grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
      tooltip: { trigger: "axis" },
      xAxis: { type: "category", data: rows.map((r) => shortDate(r.date)), boundaryGap: false, ...axisStyle, splitLine: { show: false } },
      yAxis: { type: "value", ...axisStyle },
      series: bks.map((b, i) => ({
        name: b.label, type: "line", showSymbol: false, symbolSize: 8, data: rows.map((r) => r[`bucket_${b.key}`]),
        lineStyle: { width: 2, color: ordinalBlue[i + 1] ?? ordinalBlue[0] }, itemStyle: { color: ordinalBlue[i + 1] ?? ordinalBlue[0] },
      })),
    };
  }, [t.data]);

  if (s.isLoading) return <Loading page />;
  if (s.error) return <ErrorBox error={s.error} />;

  const basis = rules.data?.duration_basis === "span" ? "ilk giriş → son çıkış süresi" : "eşleşen giriş-çıkış çiftlerinin toplamı (net)";
  const deptRows = (depts.data?.rows ?? []).filter((r) => r.times.avg_net_minutes != null).map((r) => ({
    key: r.department!, label: r.department!, hint: `${r.division} · ${num(r.metrics.office.total)} ofis günü`,
    value: r.times.avg_net_minutes!, display: minutesToHHMM(r.times.avg_net_minutes),
    sub: `11+ saat ${pct(r.work_hours.at(-1)?.pct_of_present)}`,
  })).sort((a, b) => b.value - a.value);

  const minDays = rules.data?.min_days_for_reliable_average;
  const warnRatio = rules.data?.missing_swipe_warn_ratio;
  const gap = (r: BreakdownRow) => netGap(r.metrics.missing_swipe, r.metrics.office.total, warnRatio);
  const few = (r: BreakdownRow) => !!state.q && minDays != null && r.metrics.office.total <= minDays;
  const personCols: Column<BreakdownRow>[] = [
    { key: "name", header: "Çalışan", sort: (r) => r.full_name ?? "",
      render: (r) => <span className="cell-main">{r.full_name}
        {few(r) && <em className="tag-warn" title="Ortalama henüz oturmadı">{minDays} veya daha az giriş-çıkış günü</em>}
        <small>{hr ? `${r.department} · ` : ""}{r.employee_id}</small></span> },
    { key: "days", header: "Ofis günü", align: "right", render: (r) => num(r.metrics.office.total), sort: (r) => r.metrics.office.total },
    { key: "avgnet", header: "Ort. net", align: "right", sort: (r) => r.times.avg_net_minutes,
      render: (r) => {
        const g = gap(r);
        return g.level === "warn"
          ? <span className="net-flag" title={`${num(g.days)} günde eksik okutma (boşluk): net süre olduğundan kısa görünür`}>{r.times.avg_net ?? "–"}<i aria-label="net süre güvenilir değil">!</i></span>
          : r.times.avg_net ?? "–";
      } },
    { key: "avgspan", header: "Ort. ofiste", align: "right", render: (r) => r.times.avg_span ?? "–", sort: (r) => r.times.avg_span_minutes },
    { key: "brk", header: "Ort. mola", align: "right", render: (r) => r.times.avg_break ?? "–" },
    { key: "totnet", header: "Toplam net", align: "right", render: (r) => hoursLabel(r.times.total_net_minutes), sort: (r) => r.times.total_net_minutes },
    { key: "gap", header: "Boşluklu gün", align: "right", sort: (r) => gap(r).share,
      render: (r) => {
        const g = gap(r);
        if (g.level === "none") return <span className="muted">–</span>;
        return <span className={g.level === "warn" ? "gap-warn" : "muted"} title="Eşleşmeyen giriş veya çıkış olan ofis günleri">
          {num(g.days)} <small>gün · {pct(g.share)}</small></span>;
      } },
    { key: "totspan", header: "Toplam ofiste", align: "right", render: (r) => hoursLabel(r.times.total_span_minutes), sort: (r) => r.times.total_span_minutes },
  ];
  const personRows = (people.data?.rows ?? []).filter((r) => r.metrics.office.total > 0);
  const fewRows = personRows.filter(few);

  return (
    <>
      <div className="grid-1-1">
        <Panel title="Süre dağılımı" note={`Ofise gelinen iş günleri; süre = ${basis}`}>
          <Chart option={bucketOpt} height={260} ariaLabel="Çalışma süresi gruplarına göre dağılım" />
        </Panel>
        <Panel title="Güne göre dağılım" note="Her süre grubundaki kişi sayısı">
          <Chart option={trendOpt} height={260} ariaLabel="Süre gruplarının günlere göre değişimi" />
        </Panel>
      </div>
      <Panel title="Bölümlere göre ortalama net süre" note={hr ? "Tıklayın: bölüm filtrelenir" : undefined}>
        {hr ? <RankedBars rows={deptRows} color={color.accent} onSelect={(k) => go("/sure", { department: [k] })} />
          : <Unavailable what="Bölüm kırılımı" />}
      </Panel>
      <Panel id="kisiler" title="Kişilere göre çalışma süresi"
        actions={warnRatio != null ? <span className="legend-hint"><span className="net-flag"><i aria-hidden>!</i></span>
          ofis günlerinin {pct(warnRatio)}'ı veya fazlasında eksik okutma var: net süre güvenilir değil</span> : undefined} note="Satıra tıklayın: kişi detayında net çalışma ve ofiste bulunma halkaları">
        {fewRows.length > 0 && (
          <p className="notice" role="status">
            {fewRows.length === 1 ? <><b>{fewRows[0].full_name}</b> için</> : <><b>{fewRows.length} kişinin</b></>} seçili dönemde {minDays} veya daha az
            giriş-çıkış günü var. Ortalamalar henüz oturmadı; değerler az sayıda güne dayanıyor.
          </p>
        )}
        {people.data ? <DataTable rows={personRows} columns={personCols} rowKey={(r) => r.employee_id!}
          initialSort={{ key: "totnet", dir: -1 }} dense onRowClick={(r) => go(`/kisi/${r.employee_id}`)} /> : <Loading />}
      </Panel>
      <p className="footnote">
        Eksik okutmalı günlerde net süre yalnızca eşleşen çiftlerden hesaplanır ve olduğundan kısa görünür
        ({num(s.data!.quality.missing_swipe_days)} kişi-gün). Ölçüt <code>config/rules.yaml → duration_basis</code> ile değiştirilebilir.
      </p>
    </>
  );
}
