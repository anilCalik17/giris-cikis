import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useIsFetching, useQueryClient, type Query } from "@tanstack/react-query";
import { useHealth } from "@/api/client";
import { SKELETON_DONE } from "@/components/Blocks";
import type { Health } from "@/api/types";
import { useDelayedFlag } from "@/lib/motion";
import { FilterBar, ModeToggle } from "./FilterBar";
import { SearchSpotlight } from "./SearchSpotlight";
import { CompareTray } from "./CompareTray";
import { useCompare } from "@/lib/compare";

/** Sayfa verisi sorguları (arka plan sağlık/ayar sorguları hariç) */
const META_KEYS = new Set(["health", "rules", "filters"]);
const isPageQuery = (q: Query) => !META_KEYS.has(q.queryKey[0] as string);

/** Sunucu veriyi yeniden yüklediğinde neyin değiştiğini tek cümleyle anlatır. */
function describeReload(prev: Health | null, next: Health): string {
  const parts: string[] = [];
  if (prev?.available && next.available) {
    if (!prev.available.hr && next.available.hr) parts.push("HR listesi bağlandı, gizli alanlar açıldı");
    if (prev.available.hr && !next.available.hr) parts.push("HR listesi kaldırıldı");
    if (!prev.available.absences && next.available.absences) parts.push("izin verisi bağlandı");
  }
  const added = (next.files ?? []).filter((f) => !(prev?.files ?? []).includes(f));
  if (added.length) parts.push(added.length === 1 ? `yeni dosya: ${added[0]}` : `${added.length} yeni dosya`);
  return parts.length ? `Veri güncellendi · ${parts.join(" · ")}` : "Veri güncellendi";
}

const NAV = [
  { to: "/", label: "Genel bakış", title: "Ekip nerede?" },
  { to: "/mesai", label: "Mesai düzeni", title: "Geliş, çıkış ve mesai" },
  { to: "/sure", label: "Çalışma süresi", title: "Günlük çalışma süresi" },
  { to: "/tatil", label: "Tatil günleri", title: "Hafta sonu ve tatilde çalışma" },
  { to: "/birimler", label: "Birimler", title: "Matris ve bölüm kırılımı" },
  { to: "/karsilastir", label: "Karşılaştır", title: "Kişi karşılaştırma" },
];

export function Layout() {
  const loc = useLocation();
  const { data: health } = useHealth();
  const current = NAV.find((n) => n.to === loc.pathname) ?? (loc.pathname.startsWith("/kisi") ? { title: "Kişi detayı" } : NAV[0]);
  const hrMissing = health?.available?.hr === false;
  const cmp = useCompare();

  // Sunucu veriyi yeniden yüklediğinde (ör. HR master eklendi) tüm sorguları tazele
  // Kaydırma kenarı: üst bar yalnızca içerik altına girdiğinde ayrışır (sabit çizgi yerine)
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  const qc = useQueryClient();
  const prevHealth = useRef<Health | null>(null);
  // Metin kapanışta da kalır; yalnız görünürlük değişir (giriş ve çıkış aynı alt kenardan)
  const [toast, setToast] = useState<{ id: string; text: string; open: boolean } | null>(null);
  const [freshStamp, setFreshStamp] = useState(false);
  useEffect(() => {
    if (!health?.loaded_at) return;
    const prev = prevHealth.current;
    if (prev?.loaded_at && prev.loaded_at !== health.loaded_at) {
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "health" });
      setToast({ id: health.loaded_at, text: describeReload(prev, health), open: true });
      setFreshStamp(true);
    }
    prevHealth.current = health;
  }, [health?.loaded_at, qc]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!toast?.open) return;
    const t = setTimeout(() => setToast((x) => (x ? { ...x, open: false } : x)), 4500);
    return () => clearTimeout(t);
  }, [toast?.id, toast?.open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!freshStamp) return;
    const t = setTimeout(() => setFreshStamp(false), 900);
    return () => clearTimeout(t);
  }, [freshStamp]);

  // #1 Sayfa verisi yenilenirken (filtre değişti; önceki değerler ekranda) içerik hafifçe soluklaşır.
  // İskelet gösterilirken soluklaştırılmaz (CSS: .skeleton hariç). 120 ms gecikme hızlı yanıtlarda titreşimi önler.
  const fetching = useIsFetching({ predicate: isPageQuery }) > 0;
  const stale = useDelayedFlag(fetching, 120);
  // #5 Yalnız iskelet kalktığında (ilk yükleme bitti) içerik kısa bir solmayla gelir — filtre değişimlerinde değil
  const [justLoaded, setJustLoaded] = useState(false);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = () => { setJustLoaded(true); clearTimeout(t); t = setTimeout(() => setJustLoaded(false), 260); };
    window.addEventListener(SKELETON_DONE, on);
    return () => { window.removeEventListener(SKELETON_DONE, on); clearTimeout(t); };
  }, []);

  return (
    <div className="shell">
      <nav className="rail" aria-label="Ana menü">
        <div className="brand">
          <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden>
            <rect x="2" y="16" width="5" height="10" rx="1.5" fill="#7FA8E8" />
            <rect x="9.5" y="10" width="5" height="16" rx="1.5" fill="#B9CFF2" />
            <rect x="17" y="4" width="5" height="22" rx="1.5" fill="#fff" />
          </svg>
          <span>PDKS<br /><b>Insight</b></span>
        </div>
        <ul>
          {NAV.map((n) => (
            <li key={n.to}>
              <NavLink to={{ pathname: n.to, search: loc.search }} end>{n.label}
                {n.to === "/karsilastir" && cmp.ids.length > 0 && <span className="rail-badge">{cmp.ids.length}</span>}</NavLink>
            </li>
          ))}
        </ul>
        <div className="rail-foot">
          {health?.loaded_at && <span className={`stamp ${freshStamp ? "is-fresh" : ""}`}>Veri: {new Date(health.loaded_at).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}</span>}
        </div>
      </nav>
      <main className="main">
        <header className={`topbar ${scrolled ? "is-scrolled" : ""}`}>
          <div className="topbar-row"><h1>{current.title}</h1><ModeToggle /></div>
          <FilterBar />
        </header>
        {hrMissing && (
          <p className="banner">
            HR listesi yüklenmedi: kapasite, oranlar, kaydı olmayan günler ve matris/bölüm kırılımları gösterilmiyor.
            <code>data/reference/hr_master.xlsx</code> eklendiğinde bu alanlar yeniden başlatma gerekmeden açılır.
          </p>
        )}
        <div className={`content ${stale ? "is-stale" : ""} ${justLoaded ? "just-loaded" : ""}`} aria-busy={fetching}>
          <SearchSpotlight /><Outlet />
        </div>
        <CompareTray />
        <div className={`toast-region ${cmp.ids.length > 0 && !loc.pathname.startsWith("/karsilastir") ? "above-tray" : ""}`} role="status" aria-live="polite">
          <div className={`toast ${toast?.open ? "is-shown" : ""}`} aria-hidden={!toast?.open}>
            {toast && <><i aria-hidden />{toast.text}
              <button type="button" className="toast-close" aria-label="Kapat" onClick={() => setToast({ ...toast, open: false })}>✕</button></>}
          </div>
        </div>
      </main>
    </div>
  );
}
