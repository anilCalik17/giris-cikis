import { useEffect, useMemo, useRef, useState } from "react";
import { usePresence } from "@/lib/motion";
import { searchKey } from "@/lib/format";

export interface Option { value: string; label: string; hint?: string }

interface Props {
  label: string;
  options: Option[];
  value: string[];
  onChange: (v: string[]) => void;
  width?: number;
  /** En fazla seçilebilecek sayı; doluyken seçilmemiş seçenekler pasifleşir */
  max?: number;
}

export function MultiSelect({ label, options, value, onChange, width = 200, max }: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const pop = usePresence(open, 120);

  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    // Açıkken Esc yalnız bu listeyi kapatır; preventDefault ile genel "aramayı temizle" kısayolu bu basışı yok sayar
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && ref.current?.querySelector(".ms-pop:not(.is-closing)")) { e.preventDefault(); setOpen(false); } };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, []);

  const shown = useMemo(() => {
    const k = searchKey(q); // Türkçe karakterden bağımsız ("ozturk" ~ "ÖZTÜRK")
    return options.filter((o) => searchKey(o.label).includes(k) || o.value.includes(k));
  }, [options, q]);

  const summary = value.length === 0 ? "Tümü"
    : value.length === 1 ? options.find((o) => o.value === value[0])?.label ?? value[0]
    : `${value.length} seçili`;

  const full = max != null && value.length >= max;
  const toggle = (v: string) => {
    if (value.includes(v)) onChange(value.filter((x) => x !== v));
    else if (!full) onChange([...value, v]);
  };

  return (
    <div className="ms" ref={ref} style={{ width }}>
      <span className="field-label">{label}</span>
      <button type="button" className={`ms-trigger ${value.length ? "is-set" : ""}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="ms-summary">{summary}</span>
        <svg width="10" height="6" viewBox="0 0 10 6" aria-hidden><path d="M1 1l4 4 4-4" stroke="currentColor" fill="none" strokeWidth="1.5" /></svg>
      </button>
      {pop.mounted && (
        <div className={`ms-pop ${pop.closing ? "is-closing" : ""}`} role="listbox" aria-multiselectable>
          {options.length > 8 && (
            <input className="ms-search" autoFocus placeholder="Ara" value={q} onChange={(e) => setQ(e.target.value)} />
          )}
          <div className="ms-list">
            {shown.map((o) => (
              <label key={o.value} className={`ms-opt ${full && !value.includes(o.value) ? "is-disabled" : ""}`}>
                <input type="checkbox" checked={value.includes(o.value)} disabled={full && !value.includes(o.value)} onChange={() => toggle(o.value)} />
                <span>{o.label}</span>
                {o.hint && <small>{o.hint}</small>}
              </label>
            ))}
            {shown.length === 0 && <p className="ms-empty">Eşleşen yok</p>}
            {full && <p className="ms-empty">En fazla {max} seçim yapılabilir</p>}
          </div>
          {value.length > 0 && <button type="button" className="ms-clear" onClick={() => onChange([])}>Seçimi temizle</button>}
        </div>
      )}
    </div>
  );
}
