import { useLocation } from "react-router-dom";
import { useFilterOptions } from "@/api/client";
import { useCompare } from "@/lib/compare";
import { useFilters } from "@/lib/filters";
import { personColor } from "@/lib/theme";

/**
 * Karşılaştırma tepsisi: seçim yapıldıkça alttan girer, seçim boşalınca aynı kenardan çıkar.
 * Karşılaştırma sayfasında gizlenir (seçim orada zaten görünür).
 */
export function CompareTray() {
  const { ids, toggle, clear, max } = useCompare();
  const { go } = useFilters();
  const loc = useLocation();
  const { data: opt } = useFilterOptions();
  const name = (id: string) => opt?.employees.find((e) => e.id === id)?.name ?? id;
  const shown = ids.length > 0 && !loc.pathname.startsWith("/karsilastir");

  return (
    <div className={`ctray ${shown ? "is-shown" : ""}`} aria-hidden={!shown} role="region" aria-label="Karşılaştırma seçimi">
      <span className="ctray-label">Karşılaştır <b>{ids.length}/{max}</b></span>
      <ul className="ctray-chips">
        {ids.map((id, i) => (
          <li key={id}>
            <i style={{ background: personColor[i] }} aria-hidden />
            <span>{name(id)}</span>
            <button type="button" aria-label={`${name(id)} seçimden çıkar`} onClick={() => toggle(id)} tabIndex={shown ? 0 : -1}>✕</button>
          </li>
        ))}
      </ul>
      <button type="button" className="link ctray-clear" onClick={clear} tabIndex={shown ? 0 : -1}>Temizle</button>
      <button type="button" className="btn-primary" disabled={ids.length < 2} onClick={() => go("/karsilastir")} tabIndex={shown ? 0 : -1}
        title={ids.length < 2 ? "En az 2 kişi seçin" : undefined}>
        {ids.length < 2 ? "1 kişi daha seçin" : "Karşılaştır →"}
      </button>
    </div>
  );
}
