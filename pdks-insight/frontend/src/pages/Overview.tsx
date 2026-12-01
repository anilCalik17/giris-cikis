import { useMemo, useState } from "react";
import { useBreakdown, useHrAvailable, useSummary, useTrend } from "@/api/client";
import type { BreakdownRow, GroupBy, MetricKey } from "@/api/types";
import { Chart } from "@/components/Chart";
import { ErrorBox, Loading, Panel, RankedBars, StatusStrip, Unavailable } from "@/components/Blocks";
import { useFilters } from "@/lib/filters";
import { metricValue, modeNoun, num, pct, shortDate } from "@/lib/format";
import { axisStyle, color, statusColor, statusLabel } from "@/lib/theme";

const CMP: MetricKey[] = ["office", "remote", "travel", "leave", "no_record"];

/** Matris seçili değilse ve birden fazla gerçek matris varsa matris düzeyinde, aksi halde bölüm düzeyinde kıyasla. */
function unitLevel(divRows: BreakdownRow[] | undefined, state: { division: string[] }): GroupBy {
  const realDiv = (divRows ?? []).filter((r) => r.division && r.division !== "Tanımsız");
  return state.division.length === 0 && realDiv.length > 1 ? "division" : "department";
}

export default function Overview() {
  const { state, go } = useFilters();
  const hr = useHrAvailable();
  const s = useSummary();
  const t = useTrend();
  const wk = useBreakdown("weekday", {}, hr);
  const divs = useBreakdown("division", {}, hr);
  const depts = useBreakdown("department", {}, hr);
  const level = unitLevel(divs.data?.rows, state);
  const units = level === "division" ? divs : depts;
  const [metric, setMetric] = useState<MetricKey>("office");

  const trendOpt = useMemo(() => {
    const rows = (t.data?.rows ?? []).filter((r) => r.is_workday);
    return {
      grid: { left: 8, right: 16, top: 16, bottom: 8, containLabel: true },
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "line", lineStyle: { color: color.ink3, type: "dashed" } },
        formatter: (p: { dataIndex: number }[]) => {
          const r = rows[p[0].dataIndex];
          return `<b>${shortDate(r.date)}</b><br/>Ofiste ${pct(r.office_rate)} · ${num(r.office)} kişi<br/>Uzaktan ${num(r.remote)} · İzinli ${num(r.leave)} · Kaydı yok ${num(r.no_record)}`;
        },
      },
      xAxis: { type: "category", data: rows.map((r) => shortDate(r.date)), boundaryGap: false, ...axisStyle, splitLine: { show: false } },
      yAxis: { type: "value", min: 0, max: 1, ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (v: number) => pct(v) } },
      series: [{
        type: "line", data: rows.map((r) => r.office_rate), smooth: 0.25, symbol: "circle", symbolSize: 6, showSymbol: false,
        lineStyle: { width: 2, color: statusColor.office }, itemStyle: { color: statusColor.office },
        areaStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: "rgba(31,95,191,.16)" }, { offset: 1, color: "rgba(31,95,191,0)" }] } },
        markLine: s.data && !s.data.empty ? {
          symbol: "none", silent: true, label: { formatter: `Ort. ${pct(s.data.metrics.office.pct)}`, color: color.ink2, fontSize: 11, position: "insideEndTop" },
          lineStyle: { color: color.ink3, type: "dashed", width: 1 }, data: [{ yAxis: s.data.metrics.office.pct }],
        } : undefined,
      }],
    };
  }, [t.data, s.data]);

  const weekOpt = useMemo(() => {
    const rows = (wk.data?.rows ?? []).filter((r) => r.capacity > 0).sort((a, b) => (a.weekday ?? 0) - (b.weekday ?? 0));
    return {
      grid: { left: 8, right: 8, top: 24, bottom: 8, containLabel: true },
      tooltip: { trigger: "item", formatter: (p: { dataIndex: number }) => {
        const r = rows[p.dataIndex];
        return `<b>${r.label}</b><br/>Ofiste ${pct(r.metrics.office.pct, 1)}<br/>Uzaktan ${pct(r.metrics.remote.pct, 1)}`;
      } },
      xAxis: { type: "category", data: rows.map((r) => ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"][r.weekday ?? 0]), ...axisStyle, splitLine: { show: false },
        axisLabel: { ...axisStyle.axisLabel, interval: 0 } },
      yAxis: { type: "value", max: 1, show: false },
      series: [{
        type: "bar", barWidth: "46%", data: rows.map((r) => r.metrics.office.pct),
        itemStyle: { color: statusColor.office, borderRadius: [4, 4, 0, 0] },
        label: { show: true, position: "top", color: color.ink, fontSize: 12, formatter: (p: { value: number }) => pct(p.value) },
      }],
    };
  }, [wk.data]);

  if (s.isLoading) return <Loading page />;
  if (s.error) return <ErrorBox error={s.error} />;
  const sum = s.data!;
  if (sum.empty) return <p className="empty">Seçili filtrede veri yok.</p>;

  const unitRows = (units.data?.rows ?? []).map((r) => ({
    key: (level === "division" ? r.division : r.department) ?? "",
    label: (level === "division" ? r.division : r.department) ?? "",
    hint: level === "department" ? `${r.division} · ${num(Math.round(r.headcount))} kişi` : `${num(Math.round(r.headcount))} kişi`,
    value: r.metrics[metric].pct,
    display: pct(r.metrics[metric].pct),
    sub: `${metricValue(r.metrics[metric], state.mode)} ${modeNoun(state.mode)}`,
  })).sort((a, b) => b.value - a.value);

  return (
    <>
      {hr ? <StatusStrip s={sum} mode={state.mode} /> : <Unavailable what="Durum dağılımı (ofiste, uzaktan, izinli, kaydı yok oranları)" />}

      <div className="grid-2-1">
        <Panel title="Günlük ofis doluluğu" note="İş günlerinde aktif çalışanların ofiste görülme oranı">
          {hr ? <Chart option={trendOpt} height={240} ariaLabel="Günlük ofiste olma oranı çizgi grafiği" />
            : <Unavailable what="Doluluk oranı (aktif çalışan sayısı)" />}
        </Panel>
        <Panel title="Haftanın günleri" note="Hangi gün ofis daha dolu?">
          {hr ? <Chart option={weekOpt} height={240} ariaLabel="Haftanın günlerine göre ofiste olma oranı" />
            : <Unavailable what="Günlere göre doluluk oranı" />}
        </Panel>
      </div>

      <Panel
        title={!hr ? "Birim kıyası" : level === "division" ? "Matris kıyası" : "Bölüm kıyası"}
        note={hr ? "Bir birime tıklayın: filtre uygulanır ve birim detayına geçilir" : undefined}
        actions={hr &&
          <div className="chips" role="radiogroup" aria-label="Gösterge">
            {CMP.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={metric === k} className={metric === k ? "on" : ""} onClick={() => setMetric(k)}>
                <i style={{ background: statusColor[k as keyof typeof statusColor] }} />{statusLabel[k as keyof typeof statusLabel]}
              </button>
            ))}
          </div>
        }
      >
        {hr ? <RankedBars rows={unitRows} max={1} color={statusColor[metric as keyof typeof statusColor]}
          onSelect={(k) => go("/birimler", level === "division" ? { division: [k], department: [] } : { department: [k] })} />
          : <Unavailable what="Matris ve bölüm kıyası" />}
      </Panel>

      <p className="footnote">
        Veri kalitesi: ofise gelinen günlerin {pct(sum.quality.missing_swipe_pct_of_present)}'inde eksik kart okutması var
        ({num(sum.quality.missing_swipe_days)} kişi-gün){hr ? <>; {num(sum.quality.employees_never_seen)} çalışanın dönem içinde hiç kaydı yok</> : null}.
      </p>
    </>
  );
}
