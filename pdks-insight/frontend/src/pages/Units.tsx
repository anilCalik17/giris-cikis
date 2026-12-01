import { useBreakdown, useHrAvailable, useSummary } from "@/api/client";
import type { BreakdownRow, GroupBy } from "@/api/types";
import { DataTable, ErrorBox, Loading, Panel, StatusStrip, Unavailable, type Column } from "@/components/Blocks";
import { useFilters } from "@/lib/filters";
import { num, pct } from "@/lib/format";
import { statusColor, statusLabel } from "@/lib/theme";

const KEYS = ["office", "remote", "travel", "leave", "no_record"] as const;

function MiniStrip({ r }: { r: BreakdownRow }) {
  return (
    <span className="mini-strip" aria-label={KEYS.map((k) => `${statusLabel[k]} ${pct(r.metrics[k].pct)}`).join(", ")}>
      {KEYS.map((k) => r.metrics[k].pct > 0 && (
        <i key={k} style={{ flexGrow: r.metrics[k].pct, background: statusColor[k] }} title={`${statusLabel[k]} ${pct(r.metrics[k].pct, 1)}`} />
      ))}
    </span>
  );
}

export default function Units() {
  const { state, set, go } = useFilters();
  const level: GroupBy = state.department.length ? "employee" : state.division.length ? "department" : "division";
  const hr = useHrAvailable();
  const s = useSummary();
  const b = useBreakdown(level, {}, hr);

  // Sayfanın tamamı matris/bölüm kırılımı ve kapasite oranlarından oluşur
  if (!hr) return <Unavailable what="Birimler sayfası (matris, bölüm ve kişi bazında durum oranları)" />;
  if (s.isLoading) return <Loading page />;
  if (s.error) return <ErrorBox error={s.error} />;

  const name = (r: BreakdownRow) => (level === "employee" ? r.full_name : level === "department" ? r.department : r.division) ?? "";
  const cols: Column<BreakdownRow>[] = [
    { key: "name", header: level === "employee" ? "Çalışan" : level === "department" ? "Bölüm" : "Matris",
      render: (r) => <span className="cell-main">{name(r)}{level === "employee" && <small>{r.title} · {r.employee_id}</small>}</span>,
      sort: name, width: "26%" },
    ...(level !== "employee" ? [{ key: "hc", header: "Kişi", align: "right" as const, render: (r: BreakdownRow) => num(Math.round(r.headcount)), sort: (r: BreakdownRow) => r.headcount }] : []),
    { key: "mix", header: "Durum dağılımı", render: (r) => <MiniStrip r={r} />, width: "18%" },
    { key: "office", header: "Ofiste", align: "right", render: (r) => pct(r.metrics.office.pct), sort: (r) => r.metrics.office.pct },
    { key: "remote", header: "Uzaktan", align: "right", render: (r) => pct(r.metrics.remote.pct), sort: (r) => r.metrics.remote.pct },
    { key: "leave", header: "İzinli", align: "right", render: (r) => pct(r.metrics.leave.pct), sort: (r) => r.metrics.leave.pct },
    { key: "nr", header: "Kaydı yok", align: "right", render: (r) => pct(r.metrics.no_record.pct), sort: (r) => r.metrics.no_record.pct },
    { key: "late", header: "Geç giriş", align: "right", render: (r) => pct(r.metrics.late.pct_of_present), sort: (r) => r.metrics.late.pct_of_present ?? 0 },
    { key: "in", header: "Ort. giriş", align: "right", render: (r) => r.times.avg_first_in ?? "–", sort: (r) => r.times.avg_first_in ?? "" },
    { key: "net", header: "Ort. net", align: "right", render: (r) => r.times.avg_net ?? "–", sort: (r) => r.times.avg_net_minutes ?? 0 },
  ];

  const onRow = (r: BreakdownRow) => {
    if (level === "division") set({ division: [r.division!] });
    else if (level === "department") set({ department: [r.department!] });
    else go(`/kisi/${r.employee_id}`);
  };

  return (
    <>
      <nav className="crumbs" aria-label="Birim yolu">
        <button type="button" onClick={() => set({ division: [], department: [] })} disabled={level === "division"}>Tüm birimler</button>
        {state.division.length > 0 && <>
          <span aria-hidden>/</span>
          <button type="button" onClick={() => set({ department: [] })} disabled={level === "department"}>{state.division.join(", ")}</button>
        </>}
        {state.department.length > 0 && <><span aria-hidden>/</span><span>{state.department.join(", ")}</span></>}
      </nav>

      {!s.data!.empty && <StatusStrip s={s.data!} mode={state.mode} />}

      <Panel title={level === "employee" ? "Kişiler" : level === "department" ? "Bölümler" : "Matrisler"}
        note={level === "employee" ? "Satıra tıklayın: günlük giriş-çıkış detayı" : "Satıra tıklayın: bir alt kırılıma inin"}>
        {b.data ? <DataTable rows={b.data.rows} columns={cols} rowKey={(r) => `${r.division}|${r.department}|${r.employee_id ?? ""}`}
          initialSort={{ key: level === "employee" ? "name" : "hc", dir: level === "employee" ? 1 : -1 }} onRowClick={onRow} /> : <Loading />}
      </Panel>
    </>
  );
}
