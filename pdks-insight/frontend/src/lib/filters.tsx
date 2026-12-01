/**
 * Global filtre durumu URL'de tutulur: link paylaşılınca aynı görünüm açılır,
 * tarayıcı geri tuşu filtreyi geri alır.
 */
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import type { Mode } from "@/api/types";

export interface FilterState {
  start?: string;
  end?: string;
  company: string[];
  division: string[];
  department: string[];
  q?: string;
  mode: Mode;
  /** Karşılaştırmaya seçilen siciller (en fazla COMPARE_MAX) — filtre değil, seçim; sorgu anahtarlarına girmez */
  cmp: string[];
}

export const COMPARE_MAX = 4;

interface Ctx {
  state: FilterState;
  set: (patch: Partial<FilterState>) => void;
  reset: () => void;
  /** Filtreyi güncelleyip başka sayfaya geçer (drill-down). */
  go: (pathname: string, patch?: Partial<FilterState>) => void;
  activeCount: number;
}

function applyPatch(prev: URLSearchParams, patch: Partial<FilterState>) {
  const next = new URLSearchParams(prev);
  for (const [k, v] of Object.entries(patch)) {
    next.delete(k);
    if (Array.isArray(v)) v.forEach((x) => next.append(k, x));
    else if (v !== undefined && v !== "") next.set(k, String(v));
  }
  return next;
}

const FilterCtx = createContext<Ctx | null>(null);

export function FilterProvider({ children }: { children: ReactNode }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();

  const state = useMemo<FilterState>(() => ({
    start: params.get("start") ?? undefined,
    end: params.get("end") ?? undefined,
    company: params.getAll("company"),
    division: params.getAll("division"),
    department: params.getAll("department"),
    q: params.get("q") ?? undefined,
    mode: (params.get("mode") as Mode) ?? "average",
    cmp: params.getAll("cmp").slice(0, COMPARE_MAX),
  }), [params]);

  const set = useCallback((patch: Partial<FilterState>) => {
    setParams((prev) => applyPatch(prev, patch), { replace: true });
  }, [setParams]);

  const go = useCallback((pathname: string, patch: Partial<FilterState> = {}) => {
    navigate({ pathname, search: applyPatch(params, patch).toString() });
  }, [navigate, params]);

  const reset = useCallback(() => {
    setParams((prev) => {
      const next = new URLSearchParams();
      const mode = prev.get("mode");
      if (mode) next.set("mode", mode);
      prev.getAll("cmp").forEach((c) => next.append("cmp", c)); // filtre temizlemek karşılaştırma seçimini silmez
      return next;
    }, { replace: true });
  }, [setParams]);

  const activeCount = state.company.length + state.division.length + state.department.length
    + (state.q ? 1 : 0) + (state.start || state.end ? 1 : 0);

  return <FilterCtx.Provider value={{ state, set, reset, go, activeCount }}>{children}</FilterCtx.Provider>;
}

export function useFilters() {
  const c = useContext(FilterCtx);
  if (!c) throw new Error("FilterProvider eksik");
  return c;
}
