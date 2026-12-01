import { useEffect, useRef } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { useHealth } from "@/api/client";
import { FilterBar, ModeToggle } from "./FilterBar";
import { SearchSpotlight } from "./SearchSpotlight";

const NAV = [
  { to: "/", label: "Genel bakış", title: "Ekip nerede?" },
  { to: "/mesai", label: "Mesai düzeni", title: "Geliş, çıkış ve mesai" },
  { to: "/sure", label: "Çalışma süresi", title: "Günlük çalışma süresi" },
  { to: "/tatil", label: "Tatil günleri", title: "Hafta sonu ve tatilde çalışma" },
  { to: "/birimler", label: "Birimler", title: "Matris ve bölüm kırılımı" },
];

export function Layout() {
  const loc = useLocation();
  const { data: health } = useHealth();
  const current = NAV.find((n) => n.to === loc.pathname) ?? (loc.pathname.startsWith("/kisi") ? { title: "Kişi detayı" } : NAV[0]);
  const hrMissing = health?.available?.hr === false;

  // Sunucu veriyi yeniden yüklediğinde (ör. HR master eklendi) tüm sorguları tazele
  const qc = useQueryClient();
  const loadedAt = useRef<string | null>(null);
  useEffect(() => {
    if (!health?.loaded_at) return;
    if (loadedAt.current && loadedAt.current !== health.loaded_at) {
      qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "health" });
    }
    loadedAt.current = health.loaded_at;
  }, [health?.loaded_at, qc]);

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
              <NavLink to={{ pathname: n.to, search: loc.search }} end>{n.label}</NavLink>
            </li>
          ))}
        </ul>
        <div className="rail-foot">
          {health?.loaded_at && <span>Veri: {new Date(health.loaded_at).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" })}</span>}
        </div>
      </nav>
      <main className="main">
        <header className="topbar">
          <div className="topbar-row"><h1>{current.title}</h1><ModeToggle /></div>
          <FilterBar />
        </header>
        {hrMissing && (
          <p className="banner">
            HR listesi yüklenmedi: kapasite, oranlar, kaydı olmayan günler ve matris/bölüm kırılımları gösterilmiyor.
            <code>data/reference/hr_master.xlsx</code> eklendiğinde bu alanlar yeniden başlatma gerekmeden açılır.
          </p>
        )}
        <div className="content"><SearchSpotlight /><Outlet /></div>
      </main>
    </div>
  );
}
