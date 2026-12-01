import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFilterOptions, useHrAvailable } from "@/api/client";
import { useFilters } from "@/lib/filters";
import { MultiSelect } from "./MultiSelect";
import { PersonSearch } from "./PersonSearch";

export function FilterBar() {
  const { state, set, reset, activeCount } = useFilters();
  const { data: opt } = useFilterOptions();
  const hr = useHrAvailable();

  const deptOptions = useMemo(() => (opt?.departments ?? [])
    .filter((d) => state.division.length === 0 || state.division.includes(d.division))
    .map((d) => ({ value: d.department, label: d.department, hint: d.division })), [opt, state.division]);

  return (
    <div className="filterbar" role="search">
      <div className="field">
        <span className="field-label">Dönem</span>
        <div className="daterange">
          <input type="date" aria-label="Başlangıç" value={state.start ?? opt?.date_min ?? ""} min={opt?.date_min} max={opt?.date_max}
            onChange={(e) => set({ start: e.target.value })} />
          <span aria-hidden>–</span>
          <input type="date" aria-label="Bitiş" value={state.end ?? opt?.date_max ?? ""} min={opt?.date_min} max={opt?.date_max}
            onChange={(e) => set({ end: e.target.value })} />
        </div>
      </div>
      {(opt?.companies.length ?? 0) > 1 && (
        <MultiSelect label="Şirket" value={state.company} onChange={(company) => set({ company })}
          options={(opt?.companies ?? []).map((c) => ({ value: c.code, label: c.name }))} />
      )}
      {hr && <>
        <MultiSelect label="Matris" value={state.division}
          onChange={(division) => set({ division, department: [] })}
          options={(opt?.divisions ?? []).map((d) => ({ value: d, label: d }))} />
        <MultiSelect label="Bölüm" value={state.department} width={240}
          onChange={(department) => set({ department })} options={deptOptions} />
      </>}
      <PersonSearch />
      <div className="filterbar-end">
        {activeCount > 0 && <button type="button" className="link" onClick={reset}>Filtreleri temizle</button>}
      </div>
    </div>
  );
}

/** Segment seçici: seçim göstergesi (thumb) bir segmentten diğerine kayar; sıçramaz. */
export function ModeToggle() {
  const { state, set } = useFilters();
  const wrap = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const el = wrap.current?.querySelector<HTMLButtonElement>("button.on");
    if (el) setThumb({ x: el.offsetLeft, w: el.offsetWidth });
  }, [state.mode]);
  return (
    <div className="segmented" role="radiogroup" aria-label="Gösterim" ref={wrap}>
      {thumb && <span className="segmented-thumb" aria-hidden style={{ transform: `translateX(${thumb.x}px)`, width: thumb.w }} />}
      {([["average", "Günlük ortalama"], ["total", "Dönem toplamı"]] as const).map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={state.mode === v}
          className={state.mode === v ? "on" : ""} onClick={() => set({ mode: v })}>{l}</button>
      ))}
    </div>
  );
}
