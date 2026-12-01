import { useMemo } from "react";
import { useEmployees, useFilterOptions, useHrAvailable, useRules, useSummary } from "@/api/client";
import type { EmployeeDetail, Shaped } from "@/api/types";
import { Chart } from "@/components/Chart";
import { ErrorBox, Loading, Panel } from "@/components/Blocks";
import { MultiSelect } from "@/components/MultiSelect";
import { useCompare } from "@/lib/compare";
import { useFilters } from "@/lib/filters";
import { hoursLabel, minutesToHHMM, netGap, num, pct } from "@/lib/format";
import { axisStyle, color, personColor } from "@/lib/theme";

const toMin = (s: string | null | undefined) => (s ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5)) : null);
const MONTHS = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

/** Ritim ekseni: 06:00–21:00 */
const AX_MIN = 6 * 60, AX_MAX = 21 * 60;
const axPct = (m: number) => `${(Math.min(Math.max(m, AX_MIN), AX_MAX) - AX_MIN) / (AX_MAX - AX_MIN) * 100}%`;

interface Row {
  key: string;
  label: string;
  hint?: string;
  /** sayısal değer (çubuk boyu için); null = yok */
  value: (s: Shaped) => number | null;
  display: (s: Shaped) => string;
  /** genel ortalama hücresi */
  general?: (g: Shaped) => string;
}

export default function Compare() {
  const { ids, replace, toggle, max } = useCompare();
  const { go } = useFilters();
  const hr = useHrAvailable();
  const rules = useRules();
  const { data: opt } = useFilterOptions();
  const general = useSummary({ company: [], division: [], department: [], q: undefined });
  const qs = useEmployees(ids);
  const people = qs.map((q, i) => ({ id: ids[i], color: personColor[i], data: q.data as EmployeeDetail | undefined, q }));
  const ready = people.filter((p) => p.data);
  const th = rules.data?.thresholds;
  const g = general.data && !general.data.empty ? general.data : undefined;

  const rows: Row[] = [
    { key: "days", label: "Ofis günü", value: (s) => s.metrics.office.total, display: (s) => num(s.metrics.office.total) },
    { key: "in", label: "Ort. ilk giriş", value: (s) => toMin(s.times.avg_first_in), display: (s) => s.times.avg_first_in ?? "–", general: (x) => x.times.avg_first_in ?? "–" },
    { key: "out", label: "Ort. son çıkış", value: (s) => toMin(s.times.avg_last_out), display: (s) => s.times.avg_last_out ?? "–", general: (x) => x.times.avg_last_out ?? "–" },
    { key: "net", label: "Ort. net çalışma", value: (s) => s.times.avg_net_minutes, display: (s) => s.times.avg_net ?? "–", general: (x) => x.times.avg_net ?? "–" },
    { key: "span", label: "Ort. ofiste bulunma", value: (s) => s.times.avg_span_minutes, display: (s) => s.times.avg_span ?? "–", general: (x) => x.times.avg_span ?? "–" },
    { key: "brk", label: "Ort. mola", value: (s) => toMin(s.times.avg_break), display: (s) => s.times.avg_break ?? "–", general: (x) => x.times.avg_break ?? "–" },
    { key: "totnet", label: "Toplam net", value: (s) => s.times.total_net_minutes, display: (s) => hoursLabel(s.times.total_net_minutes) },
    { key: "late", label: "Geç giriş", hint: "ofise gelinen günlerin", value: (s) => s.metrics.late.pct_of_present ?? 0, display: (s) => `${pct(s.metrics.late.pct_of_present)} · ${num(s.metrics.late.total)} gün`, general: (x) => pct(x.metrics.late.pct_of_present) },
    { key: "early", label: "Erken çıkış", value: (s) => s.metrics.early.pct_of_present ?? 0, display: (s) => `${pct(s.metrics.early.pct_of_present)} · ${num(s.metrics.early.total)} gün`, general: (x) => pct(x.metrics.early.pct_of_present) },
    { key: "ot", label: "Mesaiye kalma", value: (s) => s.metrics.overtime.pct_of_present ?? 0, display: (s) => `${pct(s.metrics.overtime.pct_of_present)} · ${num(s.metrics.overtime.total)} gün`, general: (x) => pct(x.metrics.overtime.pct_of_present) },
    { key: "gap", label: "Boşluklu gün", hint: "eksik okutma", value: (s) => (s.metrics.office.total ? s.metrics.missing_swipe.total / s.metrics.office.total : 0),
      display: (s) => `${pct(s.metrics.office.total ? s.metrics.missing_swipe.total / s.metrics.office.total : 0)} · ${num(s.metrics.missing_swipe.total)} gün`,
      general: (x) => pct(x.metrics.missing_swipe.pct_of_present) },
  ];

  /** Aylara göre ortalama net süre (yalnız ofis günleri, net hesaplanabilen) */
  const monthly = useMemo(() => {
    const months = new Set<string>();
    const series = ready.map((p) => {
      const acc = new Map<string, { sum: number; n: number }>();
      p.data!.days.forEach((d) => {
        const m = toMin(d.net);
        if (d.status !== "office" || m == null) return;
        const k = d.date.slice(0, 7);
        months.add(k);
        const a = acc.get(k) ?? { sum: 0, n: 0 };
        a.sum += m; a.n += 1; acc.set(k, a);
      });
      return { p, acc };
    });
    const keys = [...months].sort();
    return {
      grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
      legend: { top: 0, left: 0, icon: "roundRect", itemWidth: 12, itemHeight: 4, textStyle: { color: color.ink2 } },
      tooltip: { trigger: "axis", valueFormatter: (v: number | null) => (v == null ? "–" : minutesToHHMM(v)) },
      xAxis: { type: "category", data: keys.map((k) => `${MONTHS[Number(k.slice(5)) - 1]} ${k.slice(2, 4)}`), ...axisStyle, splitLine: { show: false } },
      yAxis: { type: "value", ...axisStyle, min: (v: { min: number }) => Math.max(0, Math.floor(v.min / 60) * 60 - 60),
        axisLabel: { ...axisStyle.axisLabel, formatter: (v: number) => minutesToHHMM(v) } },
      series: series.map(({ p, acc }) => ({
        name: p.data!.profile.full_name, type: "line", smooth: 0.2, symbol: "circle", symbolSize: 6, connectNulls: false,
        data: keys.map((k) => { const a = acc.get(k); return a ? Math.round(a.sum / a.n) : null; }),
        lineStyle: { width: 2, color: p.color }, itemStyle: { color: p.color },
      })),
    };
  }, [ready.map((p) => p.data).join("|")]); // eslint-disable-line react-hooks/exhaustive-deps

  const picker = (
    <MultiSelect label="Kişiler" width={280} value={ids} onChange={(v) => replace(v)} max={max}
      options={(opt?.employees ?? []).map((e) => ({ value: e.id, label: e.name, hint: `Sicil ${e.id}${hr && e.department ? ` · ${e.department}` : ""}` }))} />
  );

  if (ids.length < 2) {
    return (
      <div className="cmp-empty">
        <h2>Kişileri yan yana karşılaştırın</h2>
        <p>En fazla {max} kişi seçin: giriş-çıkış saatleri, net çalışma, geç/erken oranları ve aylık eğilim aynı ekranda.
          Kişileri buradan, arama kartlarındaki <b>Karşılaştır</b> düğmesinden ya da kişi detayından ekleyebilirsiniz.</p>
        {picker}
      </div>
    );
  }
  const err = people.find((p) => p.q.error);
  if (err) return <ErrorBox error={err.q.error} />;
  if (ready.length < people.length) return <Loading page />;

  const minDays = rules.data?.min_days_for_reliable_average;
  return (
    <>
      <div className="cmp-head">
        {picker}
        <p className="footnote">Satırlardaki çubuklar seçili kişiler arasında göreli; “Genel” sütunu aynı dönemde tüm çalışanların ortalaması.</p>
      </div>

      <div className="cmp-cards" style={{ gridTemplateColumns: `repeat(${people.length}, minmax(0, 1fr))` }}>
        {people.map(({ id, color: c, data }) => {
          const s = data!.stats;
          const gap = netGap(s.metrics.missing_swipe, s.metrics.office.total, rules.data?.missing_swipe_warn_ratio);
          return (
            <article key={id} className="cmp-card" style={{ borderTopColor: c }}>
              <header>
                <i style={{ background: c }} aria-hidden />
                <button type="button" className="cmp-name" onClick={() => go(`/kisi/${id}`)} title="Kişi detayını aç">{data!.profile.full_name}</button>
                <button type="button" className="cmp-remove" aria-label="Karşılaştırmadan çıkar" onClick={() => toggle(id)}>✕</button>
              </header>
              <small>Sicil {id}{hr && data!.profile.department ? ` · ${data!.profile.department}` : ""}</small>
              <div className="cmp-tags">
                {minDays != null && s.metrics.office.total <= minDays && <span className="tag-warn">{minDays} veya daha az gün · ortalama oturmadı</span>}
                {gap.level === "warn" && <span className="tag-warn">{num(gap.days)} günde eksik okutma · net kısa</span>}
              </div>
            </article>
          );
        })}
      </div>

      <Panel title="Günlük ritim" note={`Ortalama ilk giriş → son çıkış; koyu kısım net çalışma süresi${th ? ` · kesikli çizgiler ${th.late_after} ve ${th.early_before}` : ""}`}>
        <div className="rhythm">
          <div className="rhythm-axis" aria-hidden>
            {Array.from({ length: (AX_MAX - AX_MIN) / 60 / 3 + 1 }).map((_, i) => {
              const m = AX_MIN + i * 180;
              return <span key={m} style={{ left: axPct(m) }}>{minutesToHHMM(m)}</span>;
            })}
          </div>
          <div className="rhythm-rows">
            {th && [toMin(th.late_after)!, toMin(th.early_before)!].map((m) => <i key={m} className="rhythm-rule" style={{ left: axPct(m) }} aria-hidden />)}
            {g && toMin(g.times.avg_first_in) != null && (
              <div className="rhythm-row is-general">
                <span className="rhythm-name">Genel ortalama</span>
                <span className="rhythm-track">
                  <span className="rhythm-bar" style={{ left: axPct(toMin(g.times.avg_first_in)!), right: `calc(100% - ${axPct(toMin(g.times.avg_last_out)!)})` }} />
                </span>
                <span className="rhythm-val">{g.times.avg_first_in}–{g.times.avg_last_out}</span>
              </div>
            )}
            {people.map(({ id, color: c, data }) => {
              const t = data!.stats.times;
              const a = toMin(t.avg_first_in), b = toMin(t.avg_last_out);
              const span = a != null && b != null ? b - a : 0;
              const netShare = span > 0 && t.avg_net_minutes != null ? Math.min(t.avg_net_minutes / span, 1) : 0;
              return (
                <div key={id} className="rhythm-row" title={`${data!.profile.full_name}: ${t.avg_first_in ?? "–"}–${t.avg_last_out ?? "–"} · net ${t.avg_net ?? "–"}`}>
                  <span className="rhythm-name"><i style={{ background: c }} aria-hidden />{data!.profile.full_name}</span>
                  <span className="rhythm-track">
                    {a != null && b != null && (
                      <span className="rhythm-bar" style={{ left: axPct(a), right: `calc(100% - ${axPct(b)})`, background: `color-mix(in srgb, ${c} 28%, transparent)` }}>
                        <span className="rhythm-net" style={{ width: `${netShare * 100}%`, background: c }} />
                      </span>
                    )}
                  </span>
                  <span className="rhythm-val">{t.avg_first_in ?? "–"}–{t.avg_last_out ?? "–"} <small>net {t.avg_net ?? "–"}</small></span>
                </div>
              );
            })}
          </div>
        </div>
      </Panel>

      <Panel title="Ölçüler">
        <div className="table-wrap">
          <table className="dt cmp-table">
            <thead>
              <tr>
                <th style={{ textAlign: "left" }}>Ölçü</th>
                {people.map(({ id, color: c, data }) => (
                  <th key={id} style={{ textAlign: "left" }}><span className="cmp-th"><i style={{ background: c }} />{data!.profile.full_name}</span></th>
                ))}
                <th style={{ textAlign: "right" }}>Genel</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const vals = people.map((p) => r.value(p.data!.stats));
                const top = Math.max(...vals.map((v) => v ?? 0), 0.0001);
                return (
                  <tr key={r.key}>
                    <td><span className="cell-main">{r.label}{r.hint && <small>{r.hint}</small>}</span></td>
                    {people.map((p, i) => (
                      <td key={p.id}>
                        <span className="cmp-cell">
                          <span className="cmp-val">{r.display(p.data!.stats)}</span>
                          <span className="cmp-bar"><span style={{ width: `${((vals[i] ?? 0) / top) * 100}%`, background: p.color }} /></span>
                        </span>
                      </td>
                    ))}
                    <td style={{ textAlign: "right" }} className="muted">{g && r.general ? r.general(g) : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Aylara göre ortalama net çalışma" note="Her ay, ofise gelinen ve net süresi hesaplanabilen günlerin ortalaması">
        <Chart option={monthly} height={280} ariaLabel="Kişilerin aylık ortalama net çalışma süresi" />
      </Panel>
    </>
  );
}
