import { useMemo } from "react";
import { useBreakdown, useHrAvailable, useSummary, useTrend } from "@/api/client";
import type { BreakdownRow } from "@/api/types";
import { Chart } from "@/components/Chart";
import { DataTable, ErrorBox, Loading, Panel, Stat, type Column } from "@/components/Blocks";
import { useFilters } from "@/lib/filters";
import { metricValue, num, pct, shortDate } from "@/lib/format";
import { axisStyle, color, statusColor } from "@/lib/theme";

const WD = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];

export default function OffDays() {
  const { state, go } = useFilters();
  const hr = useHrAvailable();
  const s = useSummary();
  const t = useTrend();
  const people = useBreakdown("employee");
  // Oranların paydası aktif çalışan sayısıdır (işe giriş/çıkış tarihi) -> HR listesi olmadan gösterilmez
  const rate = (v: number) => (hr ? pct(v, 1) : "oran kullanılamıyor (HR listesi yok)");

  const opt = useMemo(() => {
    const rows = (t.data?.rows ?? []).filter((r) => !r.is_workday);
    return {
      tooltip: { trigger: "item", formatter: (p: { dataIndex: number }) => {
        const r = rows[p.dataIndex];
        return `<b>${shortDate(r.date)}</b>${r.holiday_name ? ` — ${r.holiday_name}` : ""}<br/>Ofiste ${num(r.office)} kişi<br/>Uzaktan ${num(r.remote)} · İzinli ${num(r.leave)}`;
      } },
      xAxis: { type: "category", ...axisStyle, data: rows.map((r) => `${shortDate(r.date)}\n${WD[(new Date(r.date).getDay() + 6) % 7]}`) },
      yAxis: { type: "value", minInterval: 1, ...axisStyle },
      series: [{ type: "bar", barMaxWidth: 28, data: rows.map((r) => ({ value: r.present, itemStyle: { color: r.holiday_name ? color.navy : statusColor.office, borderRadius: [4, 4, 0, 0] } })),
        label: { show: true, position: "top", color: color.ink, fontSize: 11, formatter: (p: { value: number }) => (p.value ? String(p.value) : "") } }],
    };
  }, [t.data]);

  if (s.isLoading) return <Loading />;
  if (s.error) return <ErrorBox error={s.error} />;
  const o = s.data!.offday;
  const p = s.data!.period;

  const cols: Column<BreakdownRow>[] = [
    { key: "name", header: "Çalışan", render: (r) => <span className="cell-main">{r.full_name}{hr && <small>{r.department}</small>}</span>, sort: (r) => r.full_name ?? "" },
    { key: "off", header: "Tatilde ofis günü", align: "right", render: (r) => num(r.offday.office.total), sort: (r) => r.offday.office.total },
    { key: "remote", header: "Tatilde uzaktan", align: "right", render: (r) => num(r.offday.remote.total), sort: (r) => r.offday.remote.total },
  ];
  const workedOff = (people.data?.rows ?? []).filter((r) => r.offday.office.total + r.offday.remote.total > 0);

  return (
    <>
      <div className="stats-row">
        <Stat label="Tatil / hafta sonu günü" value={num(p.off_days)} sub={p.holidays.length ? p.holidays.map((h) => h.name).join(", ") : "Resmi tatil yok"} />
        <Stat label="Ofise gelen" value={metricValue(o.office, state.mode)} sub={<>{state.mode === "total" ? "kişi-gün" : "kişi / gün ort."} · {rate(o.office.pct)}</>} />
        <Stat label="Uzaktan çalışan" value={metricValue(o.remote, state.mode)} sub={rate(o.remote.pct)} />
        <Stat label="İzin kaydı olan" value={metricValue(o.leave, state.mode)} sub={rate(o.leave.pct)} tone="muted" />
      </div>
      <Panel title="Tatil ve hafta sonu günlerinde ofis" note="Lacivert çubuklar resmi tatil; mavi çubuklar hafta sonu">
        <Chart option={opt} height={260} ariaLabel="Tatil günlerinde ofise gelen kişi sayısı" />
      </Panel>
      <Panel id="kisiler" title="Tatilde çalışan kişiler" note="Satıra tıklayın: günlük detay">
        {people.data ? <DataTable rows={workedOff} columns={cols} rowKey={(r) => r.employee_id!} initialSort={{ key: "off", dir: -1 }}
          dense onRowClick={(r) => go(`/kisi/${r.employee_id}`)} /> : <Loading />}
      </Panel>
    </>
  );
}
