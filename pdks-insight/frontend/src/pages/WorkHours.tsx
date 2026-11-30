import { useMemo } from "react";
import { useBreakdown, useSummary, useTrend } from "@/api/client";
import type { Bucket } from "@/api/types";
import { Chart } from "@/components/Chart";
import { ErrorBox, Loading, Panel, RankedBars } from "@/components/Blocks";
import { useFilters } from "@/lib/filters";
import { metricValue, minutesToHHMM, modeNoun, num, pct, shortDate } from "@/lib/format";
import { axisStyle, color, ordinalBlue } from "@/lib/theme";

export default function WorkHours() {
  const { state, go } = useFilters();
  const s = useSummary();
  const t = useTrend();
  const depts = useBreakdown("department");

  const bucketOptFor = (buckets: Bucket[]) => ({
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
  });
  const bucketOpt = useMemo(() => bucketOptFor(s.data?.work_hours ?? []), [s.data, state.mode]);
  const spanOpt = useMemo(() => bucketOptFor(s.data?.work_hours_span ?? []), [s.data, state.mode]);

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

  if (s.isLoading) return <Loading />;
  if (s.error) return <ErrorBox error={s.error} />;

  const deptRows = (depts.data?.rows ?? []).filter((r) => r.times.avg_net_minutes != null).map((r) => ({
    key: r.department!, label: r.department!, hint: `${r.division} · ${num(r.metrics.office.total)} ofis günü`,
    value: r.times.avg_net_minutes!, display: minutesToHHMM(r.times.avg_net_minutes),
    sub: `11+ saat ${pct(r.work_hours.at(-1)?.pct_of_present)}`,
  })).sort((a, b) => b.value - a.value);

  return (
    <>
      <div className="grid-1-1">
        <Panel title="Net süre dağılımı" note="Ofise gelinen iş günleri; süre = eşleşen giriş-çıkış çiftlerinin toplamı">
          <Chart option={bucketOpt} height={260} ariaLabel="Net çalışma süresi gruplarına göre dağılım" />
        </Panel>
        <Panel title="Ofiste bulunma dağılımı" note="Ofise gelinen iş günleri; süre = ilk giriş → son çıkış (mola dahil)">
          <Chart option={spanOpt} height={260} ariaLabel="Ofiste bulunma süresi gruplarına göre dağılım" />
        </Panel>
      </div>
      <div className="grid-1-1">
        <Panel title="Güne göre dağılım (net süre)" note="Her süre grubundaki kişi sayısı">
          <Chart option={trendOpt} height={260} ariaLabel="Süre gruplarının günlere göre değişimi" />
        </Panel>
      </div>
      <Panel title="Bölümlere göre ortalama net süre" note="Tıklayın: bölüm filtrelenir">
        <RankedBars rows={deptRows} color={color.accent} onSelect={(k) => go("/sure", { department: [k] })} />
      </Panel>
      <p className="footnote">
        Eksik okutmalı günlerde net süre yalnızca eşleşen çiftlerden hesaplanır ve olduğundan kısa görünür
        ({num(s.data!.quality.missing_swipe_days)} kişi-gün). Ofiste bulunma süresi (ilk giriş → son çıkış) molaları da içerir; net süre ise yalnızca eşleşen çiftleri sayar.
      </p>
    </>
  );
}
