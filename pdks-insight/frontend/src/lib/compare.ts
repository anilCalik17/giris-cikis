import { COMPARE_MAX, useFilters } from "@/lib/filters";

/** Karşılaştırma seçimi (URL'deki `cmp`): ekle/çıkar, en fazla COMPARE_MAX kişi. */
export function useCompare() {
  const { state, set } = useFilters();
  const ids = state.cmp;
  const has = (id: string) => ids.includes(id);
  const full = ids.length >= COMPARE_MAX;
  const toggle = (id: string) => {
    if (has(id)) set({ cmp: ids.filter((x) => x !== id) });
    else if (!full) set({ cmp: [...ids, id] });
  };
  const replace = (next: string[]) => set({ cmp: next.slice(0, COMPARE_MAX) });
  const clear = () => set({ cmp: [] });
  return { ids, has, full, toggle, replace, clear, max: COMPARE_MAX };
}
