import { useEffect, useRef, useState } from "react";

/**
 * Kapanırken çıkış animasyonu oynayabilmesi için öğeyi kısa bir süre DOM'da tutar.
 * open=true -> hemen mount; open=false -> `exitMs` boyunca `closing` true, sonra unmount.
 * Kapanış sırasında yeniden açılırsa çıkış iptal edilir (kesintisiz).
 */
export function usePresence(open: boolean, exitMs: number) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (open) { setMounted(true); setClosing(false); return; }
    if (!mounted) return;
    setClosing(true);
    const t = setTimeout(() => { setMounted(false); setClosing(false); }, exitMs);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return { mounted, closing };
}

/** Değer `delayMs` boyunca true kalırsa true döner — hızlı yanıtlarda titreşimi önler. */
export function useDelayedFlag(flag: boolean, delayMs: number) {
  const [on, setOn] = useState(false);
  const t = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => {
    clearTimeout(t.current);
    if (flag) t.current = setTimeout(() => setOn(true), delayMs);
    else setOn(false);
    return () => clearTimeout(t.current);
  }, [flag, delayMs]);
  return on;
}

/** Klavyeyle yapılan işlemler animasyonsuz olmalı: tetikleyen bileşen bu olayı yayınlar, dinleyenler geçişi atlar. */
export const KEYBOARD_INSTANT = "pdks:keyboard-instant";
export const announceKeyboardAction = () => window.dispatchEvent(new Event(KEYBOARD_INSTANT));

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Kaydırma bitince çözülür (scrollend desteklenmiyorsa üst sınır kadar bekler). Kaydırma yoksa hemen. */
function scrollSettled(target: EventTarget, maxMs: number) {
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; target.removeEventListener("scrollend", finish); resolve(); } };
    target.addEventListener("scrollend", finish, { once: true });
    setTimeout(finish, maxMs);
  });
}

let activeFlash: Animation[] = [];

/**
 * Takvimden seçilen günü günlük kayıtlarda gösterir:
 * 1) panel görünmüyorsa sayfa, panel üst bar altına gelecek şekilde kayar;
 * 2) tablo kendi içinde kayar ve satır listenin başına gelir (yapışkan başlığın hemen altı);
 * 3) iki kayma bitince satır yeşil iki kez yanıp söner (az hareket tercihinde tek yumuşak vurgu).
 */
export async function revealRow(panel: HTMLElement, rowKey: string, flashColor: string, restColor: string) {
  const wrap = panel.querySelector<HTMLElement>(".table-wrap");
  const row = wrap?.querySelector<HTMLElement>(`tr[data-row-key="${CSS.escape(rowKey)}"]`);
  if (!wrap || !row) return;
  const reduce = prefersReducedMotion();
  const behavior: ScrollBehavior = reduce ? "auto" : "smooth";

  // 1) Sayfa: panelin üstü yapışkan üst barın altında ve ekranın üst kısmında olsun
  const topbar = document.querySelector<HTMLElement>(".topbar")?.offsetHeight ?? 0;
  const panelTop = panel.getBoundingClientRect().top;
  const pageWait: Promise<void>[] = [];
  if (panelTop < topbar + 8 || panelTop > window.innerHeight * 0.35) {
    window.scrollTo({ top: window.scrollY + panelTop - topbar - 16, behavior });
    pageWait.push(scrollSettled(window, 700));
  }

  // 2) Tablo: satır, yapışkan başlığın hemen altına (liste o günden başlasın)
  const head = wrap.querySelector("thead")?.getBoundingClientRect().height ?? 0;
  const rowTop = row.getBoundingClientRect().top - wrap.getBoundingClientRect().top + wrap.scrollTop;
  const top = Math.max(0, rowTop - head);
  if (Math.abs(wrap.scrollTop - top) > 1) {
    wrap.scrollTo({ top, behavior });
    pageWait.push(scrollSettled(wrap, 700));
  }
  await Promise.all(pageWait);

  // 3) Yanıp sönme: hücre arka planı (tablo satırında transform/pseudo katman güvenilir değil).
  // Art arda tıklamada önceki vurgu iptal edilir, yenisi baştan başlar.
  activeFlash.forEach((a) => a.cancel());
  const cells = Array.from(row.children) as HTMLElement[];
  // Son kare = satırın kalıcı seçili tonu: animasyon bitince renk sıçramaz
  const keyframes = reduce
    ? [{ backgroundColor: flashColor }, { backgroundColor: restColor }]
    : [
        { backgroundColor: restColor }, { backgroundColor: flashColor, offset: 0.18 },
        { backgroundColor: restColor, offset: 0.42 }, { backgroundColor: flashColor, offset: 0.6 },
        { backgroundColor: restColor },
      ];
  activeFlash = cells.map((td) => td.animate(keyframes, { duration: reduce ? 900 : 1300, easing: "ease" }));
}
