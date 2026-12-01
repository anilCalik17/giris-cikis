export type Mode = "total" | "average";
export type GroupBy = "company" | "division" | "department" | "employee" | "weekday" | "position" | "title" | "location";

export interface Metric {
  total: number;
  average: number;
  value: number;
  pct: number;
  pct_of_present?: number;
}

export type MetricKey =
  | "office" | "remote" | "travel" | "leave" | "no_record"
  | "late" | "early" | "overtime" | "night" | "missing_swipe";

export interface Bucket extends Metric { key: string; label: string }

export interface Period {
  start: string | null;
  end: string | null;
  calendar_days: number;
  working_days: number;
  off_days: number;
  holidays: { date: string; name: string }[];
}

export interface Times {
  avg_first_in: string | null;
  avg_last_out: string | null;
  avg_net: string | null;
  avg_span: string | null;
  avg_break: string | null;
  avg_net_minutes: number | null;
  avg_span_minutes: number | null;
  /** Dönem toplamı (dakika), ofise gelinen iş günleri üzerinden */
  total_net_minutes: number;
  total_span_minutes: number;
}

export interface Shaped {
  employees: number;
  employees_seen: number;
  headcount: number;
  capacity: number;
  metrics: Record<MetricKey, Metric>;
  work_hours: Bucket[];
  offday: { headcount: number; office: Metric; remote: Metric; leave: Metric; travel: Metric };
  times: Times;
}

export interface Summary extends Shaped {
  period: Period;
  mode: Mode;
  empty?: boolean;
  quality: { missing_swipe_days: number; missing_swipe_pct_of_present: number; employees_never_seen: number };
}

export type BreakdownRow = Shaped & {
  company_code?: string;
  company_name?: string;
  division?: string;
  department?: string;
  employee_id?: string;
  full_name?: string;
  position?: string;
  title?: string;
  weekday?: number;
  label?: string;
};

export interface Breakdown { period: Period; mode: Mode; by: GroupBy; rows: BreakdownRow[] }

export interface TrendRow {
  date: string;
  active: number;
  office: number; remote: number; travel: number; leave: number; no_record: number;
  late: number; early: number; overtime: number; night: number; present: number;
  is_workday: boolean;
  holiday_name: string | null;
  office_rate: number | null;
  late_rate: number | null;
  [bucket: `bucket_${string}`]: number;
}

export interface Trend { rows: TrendRow[]; buckets: { key: string; label: string; min: number; max: number }[] }

export interface DayDetail {
  date: string;
  weekday: string;
  is_workday: boolean;
  holiday: string | null;
  status: "office" | "remote" | "travel" | "leave" | "no_record" | "off";
  absence_types: string | null;
  first_in: string | null;
  last_out: string | null;
  net: string | null;
  span: string | null;
  break: string | null;
  late: boolean; early: boolean; overtime: boolean; night: boolean; missing_swipe: boolean;
  pairs: { in: string | null; out: string | null }[];
}

export interface EmployeeDetail {
  period: Period;
  profile: Record<"employee_id" | "full_name" | "company_name" | "location" | "division" | "department" | "position" | "title", string>;
  stats: Shaped;
  days: DayDetail[];
}

export interface FilterOptions {
  date_min: string;
  date_max: string;
  companies: { code: string; name: string }[];
  divisions: string[];
  departments: { division: string; department: string }[];
  positions: string[];
  employees: { id: string; name: string; department: string }[];
}

export interface Health {
  ok: boolean;
  loaded_at: string | null;
  notes: string[];
  files?: string[];
  /** Opsiyonel kaynakların yüklenip yüklenmediği; eksik kaynağa bağlı alanlar gizlenir. */
  available?: { hr: boolean; absences: boolean };
  last_error?: string | null;
}
