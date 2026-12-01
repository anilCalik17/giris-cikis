import { useEffect, useMemo, useRef, useState } from "react";
import { useFilterOptions, useHrAvailable } from "@/api/client";
import { useFilters } from "@/lib/filters";
import { searchKey } from "@/lib/format";
import { announceKeyboardAction, usePresence } from "@/lib/motion";

const MAX = 7;

/** Vurgulu eşleşme: aranan parça kalın gösterilir (aksan/harf farkı gözetmeden). */
function Highlight({ text, q }: { text: string; q: string }) {
  const k = searchKey(q);
  if (!k) return <>{text}</>;
  // searchKey uzunluğu korur (tek karakter -> tek karakter), boşluk normalizasyonu hariç
  const i = searchKey(text).indexOf(k);
  if (i < 0 || searchKey(text).length !== text.length) return <>{text}</>;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + k.length)}</mark>{text.slice(i + k.length)}</>;
}

/**
 * Kişi arama kutusu: yazarken eşleşen kişileri anında listeler.
 * Öneriye tıkla / Enter -> doğrudan kişi detayı. Öneri seçmeden Enter -> sayfalar aramaya göre filtrelenir.
 */
export function PersonSearch() {
  const { state, set, go } = useFilters();
  const { data: opt } = useFilterOptions();
  const hr = useHrAvailable();
  const [q, setQ] = useState(state.q ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  /** Esc: aramayı anında temizler (klavye işlemi -> animasyonsuz) */
  const clearByKeyboard = () => {
    announceKeyboardAction();
    setQ("");
    setOpen(false);
    if (state.q) set({ q: undefined });
  };

  useEffect(() => setQ(state.q ?? ""), [state.q]);
  useEffect(() => {
    const t = setTimeout(() => { if ((state.q ?? "") !== q) set({ q }); }, 300);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  // Kapanış animasyonu sırasında liste son haliyle donar (seçim sonrası q temizlense de içerik değişmez)
  const frozenQ = useRef(q);
  const listQ = open && q.trim() ? q : frozenQ.current;
  if (open && q.trim()) frozenQ.current = q;

  const matches = useMemo(() => {
    const k = searchKey(listQ);
    if (!k) return [];
    return (opt?.employees ?? []).filter((e) => searchKey(e.name).includes(k) || e.id.includes(k));
  }, [opt, listQ]);
  useEffect(() => setActive(-1), [q]);

  // Sayfanın herhangi bir yerinde Esc: arama aktifse temizle. Window'da dinlenir -> document'taki
  // liste/diyalog kapatıcılar önce çalışır; onlar preventDefault yaptıysa bu basış yok sayılır.
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || !state.q) return;
      const t = e.target as HTMLElement | null;
      if (t && t !== input.current && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      clearByKeyboard();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [state.q]); // eslint-disable-line react-hooks/exhaustive-deps

  // Kişiye gidince arama temizlenir: kişi detayı zaten tek kişiye odaklı
  const pick = (id: string) => { setOpen(false); setQ(""); go(`/kisi/${id}`, { q: undefined }); };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, Math.min(matches.length, MAX) - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, -1)); }
    else if (e.key === "Escape") {
      e.preventDefault();
      if (q || state.q) clearByKeyboard();
      else input.current?.blur();
    }
    else if (e.key === "Enter") {
      if (active >= 0 && matches[active]) pick(matches[active].id);
      else { set({ q }); setOpen(false); }
    }
  };

  const showPop = open && q.trim().length > 0;
  const pop = usePresence(showPop, 120);
  return (
    <div className="field psearch" ref={box}>
      <span className="field-label">Kişi</span>
      <input ref={input} className={`search ${state.q ? "is-set" : ""}`} type="search" placeholder="Ad veya sicil" aria-keyshortcuts="Escape" title="Esc: aramayı temizle" value={q}
        role="combobox" aria-expanded={showPop} aria-controls="psearch-list" aria-autocomplete="list"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey} />
      {pop.mounted && (
        <div className={`psearch-pop ${pop.closing ? "is-closing" : ""}`} id="psearch-list" role="listbox">
          {matches.length === 0 ? <p className="psearch-empty">Eşleşen kişi yok</p> : (
            <>
              <p className="psearch-head">{matches.length} kişi · kişiye gitmek için seçin</p>
              {matches.slice(0, MAX).map((m, i) => (
                <button key={m.id} type="button" role="option" aria-selected={i === active}
                  className={`psearch-opt ${i === active ? "on" : ""}`} onMouseEnter={() => setActive(i)} onClick={() => pick(m.id)}>
                  <span className="psearch-avatar" aria-hidden>{m.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
                  <span className="psearch-name"><span className="psearch-label"><Highlight text={m.name} q={listQ} /></span>
                    <small>Sicil {m.id}{hr && m.department ? ` · ${m.department}` : ""}</small></span>
                  <span className="psearch-go" aria-hidden>→</span>
                </button>
              ))}
              {matches.length > MAX && <p className="psearch-more">+{matches.length - MAX} kişi daha</p>}
            </>
          )}
          <p className="psearch-foot"><kbd>Enter</kbd> sayfayı bu aramaya göre filtreler · <kbd>↑</kbd><kbd>↓</kbd> seç</p>
        </div>
      )}
    </div>
  );
}
