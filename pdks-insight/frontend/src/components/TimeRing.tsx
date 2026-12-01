import { useEffect, useState } from "react";
import { hoursLabel, minutesToHHMM } from "@/lib/format";
import { color } from "@/lib/theme";

/** Halka bu süreye ulaşınca tam dolu görünür (günlük ortalamalar için 12 saat). */
export const RING_FULL_MINUTES = 12 * 60;

const SIZE = 184;
const STROKE = 16;
const R = (SIZE - STROKE) / 2;
const C = 2 * Math.PI * R;

function diffLabel(d: number) {
  const r = Math.round(Math.abs(d));
  if (r === 0) return "genel ortalamayla aynı";
  const txt = r >= 60 ? `${Math.floor(r / 60)} sa ${String(r % 60).padStart(2, "0")} dk` : `${r} dk`;
  return `genel ortalamadan ${txt} ${d > 0 ? "fazla" : "az"}`;
}

/**
 * Dairesel süre göstergesi: halka kişinin günlük ortalamasıyla dolar,
 * farklı renkli işaret aynı ölçünün genel ortalamasını gösterir.
 */
export function TimeRing({ label, minutes, benchmark, total, benchmarkTotal, fill, caveat }: {
  label: string;
  minutes: number | null;
  benchmark: number | null;
  total?: number;
  benchmarkTotal?: number | null;
  fill: string;
  /** Değerin güvenilirliğini etkileyen durum (ör. eksik okutma boşlukları) */
  caveat?: string;
}) {
  // İlk çizimde boş başlar, ardından dolar (CSS geçişi)
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(minutes ?? 0));
    return () => cancelAnimationFrame(id);
  }, [minutes]);

  const frac = (m: number) => Math.min(Math.max(m / RING_FULL_MINUTES, 0), 1);
  const angle = benchmark != null ? frac(benchmark) * 360 - 90 : null; // 12 yönünden saat yönünde
  const rad = angle != null ? (angle * Math.PI) / 180 : 0;
  const cx = SIZE / 2, cy = SIZE / 2;
  const tick = angle != null && {
    x1: cx + (R - STROKE / 2 - 5) * Math.cos(rad), y1: cy + (R - STROKE / 2 - 5) * Math.sin(rad),
    x2: cx + (R + STROKE / 2 + 5) * Math.cos(rad), y2: cy + (R + STROKE / 2 + 5) * Math.sin(rad),
  };
  const diff = minutes != null && benchmark != null ? minutes - benchmark : null;
  const tip = `${label}: günlük ortalama ${minutesToHHMM(minutes)}`
    + (benchmark != null ? ` · genel ortalama ${minutesToHHMM(benchmark)}` : "")
    + ` · halka ${RING_FULL_MINUTES / 60} saatte dolar`;

  return (
    <figure className="ring" title={tip}>
      <figcaption>{label}{caveat && <em className="ring-caveat">{caveat}</em>}</figcaption>
      <div className="ring-svg">
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={tip}>
          <circle cx={cx} cy={cy} r={R} fill="none" stroke={color.rule} strokeWidth={STROKE} />
          <circle cx={cx} cy={cy} r={R} fill="none" stroke={fill} strokeWidth={STROKE} strokeLinecap="round"
            strokeDasharray={C} strokeDashoffset={C * (1 - frac(shown))}
            transform={`rotate(-90 ${cx} ${cy})`} className="ring-arc" />
          {tick && <line {...tick} stroke={color.benchmark} strokeWidth={4} strokeLinecap="round" />}
        </svg>
        <div className="ring-center">
          <strong>{minutesToHHMM(minutes)}</strong>
          <span>günlük ortalama</span>
          {benchmark != null && <span className="ring-bench"><i />Genel {minutesToHHMM(benchmark)}</span>}
        </div>
      </div>
      {diff != null && <p className={`ring-diff ${diff >= 0 ? "up" : "down"}`}>{diffLabel(diff)}</p>}
      {total != null && (
        <p className="ring-total">
          Dönem toplamı <b>{hoursLabel(total)}</b>
          {benchmarkTotal != null && <> · kişi başı genel <b className="bench">{hoursLabel(benchmarkTotal)}</b></>}
        </p>
      )}
    </figure>
  );
}
