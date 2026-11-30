import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { Breakdown, EmployeeDetail, FilterOptions, GroupBy, Health, Summary, Trend } from "./types";
import { useFilters, type FilterState } from "@/lib/filters";

const BASE = import.meta.env.VITE_API_BASE ?? "";

function qs(f: Partial<FilterState>, extra: Record<string, string | undefined> = {}) {
  const p = new URLSearchParams();
  if (f.start) p.set("start", f.start);
  if (f.end) p.set("end", f.end);
  f.company?.forEach((v) => p.append("company", v));
  f.division?.forEach((v) => p.append("division", v));
  f.department?.forEach((v) => p.append("department", v));
  if (f.q) p.set("q", f.q);
  Object.entries(extra).forEach(([k, v]) => v !== undefined && p.set(k, v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} — ${path}`);
  return res.json() as Promise<T>;
}

export const api = {
  health: () => get<Health>("/api/health"),
  filters: () => get<FilterOptions>("/api/filters"),
  reload: () => fetch(`${BASE}/api/admin/reload`, { method: "POST" }).then((r) => r.json()),
};

export function useFilterOptions() {
  return useQuery({ queryKey: ["filters"], queryFn: api.filters, staleTime: Infinity });
}

export interface Rules {
  thresholds: { late_after: string; night_start: string; night_end: string };
  shifts: { key: string; label: string; start: string; end: string; early_before: string; overtime_after: string }[];
  default_shift: string;
}
export function useRules() {
  return useQuery({ queryKey: ["rules"], queryFn: () => get<Rules>("/api/rules"), staleTime: Infinity });
}

export function useHealth() {
  return useQuery({ queryKey: ["health"], queryFn: api.health, staleTime: 60_000 });
}

export function useSummary(override: Partial<FilterState> = {}) {
  const { state } = useFilters();
  const f = { ...state, ...override };
  return useQuery({
    queryKey: ["summary", f],
    queryFn: () => get<Summary>(`/api/summary${qs(f, { mode: f.mode })}`),
    placeholderData: keepPreviousData,
  });
}

export function useBreakdown(by: GroupBy, override: Partial<FilterState> = {}, enabled = true) {
  const { state } = useFilters();
  const f = { ...state, ...override };
  return useQuery({
    queryKey: ["breakdown", by, f],
    queryFn: () => get<Breakdown>(`/api/breakdown${qs(f, { by, mode: f.mode })}`),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useTrend() {
  const { state } = useFilters();
  return useQuery({
    queryKey: ["trend", state],
    queryFn: () => get<Trend>(`/api/trend${qs(state)}`),
    placeholderData: keepPreviousData,
  });
}

export function useEmployee(id: string | undefined) {
  const { state } = useFilters();
  return useQuery({
    queryKey: ["employee", id, state.start, state.end],
    queryFn: () => get<EmployeeDetail>(`/api/employees/${encodeURIComponent(id!)}${qs({ start: state.start, end: state.end })}`),
    enabled: !!id,
  });
}
