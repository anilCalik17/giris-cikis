import { useEffect, useMemo, useRef, useState } from "react";

export interface Option { value: string; label: string; hint?: string }

interface Props {
  label: string;
  options: Option[];
  value: string[];
  onChange: (v: string[]) => void;
  width?: number;
}

export function MultiSelect({ label, options, value, onChange, width = 200 }: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, []);

  const shown = useMemo(() => {
    const k = q.toLocaleLowerCase("tr");
    return options.filter((o) => o.label.toLocaleLowerCase("tr").includes(k));
  }, [options, q]);

  const summary = value.length === 0 ? "Tümü"
    : value.length === 1 ? options.find((o) => o.value === value[0])?.label ?? value[0]
    : `${value.length} seçili`;

  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);

  return (
    <div className="ms" ref={ref} style={{ width }}>
      <span className="field-label">{label}</span>
      <button type="button" className={`ms-trigger ${value.length ? "is-set" : ""}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="ms-summary">{summary}</span>
        <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden><path d="M1 1l4 4 4-4" stroke="currentColor" fill="none" strokeWidth="1.5" /></svg>
      </button>
      {open && (
        <div className="ms-pop" role="listbox" aria-multiselectable>
          {options.length > 8 && (
            <input className="ms-search" autoFocus placeholder="Ara" value={q} onChange={(e) => setQ(e.target.value)} />
          )}
          <div className="ms-list">
            {shown.map((o) => (
              <label key={o.value} className="ms-opt">
                <input type="checkbox" checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
                <span>{o.label}</span>
                {o.hint && <small>{o.hint}</small>}
              </label>
            ))}
            {shown.length === 0 && <p className="ms-empty">Eşleşen yok</p>}
          </div>
          {value.length > 0 && <button type="button" className="ms-clear" onClick={() => onChange([])}>Seçimi temizle</button>}
        </div>
      )}
    </div>
  );
}
