"use client";

import { useEffect, useRef } from "react";

import { FOCUS_HOME } from "@/components/classic/keep-focus";

/** The open player or the add list on tablets and phones, from the bottom of the screen. A modal dialog, so focus stays
 * inside; Esc, its own close button or a tap outside closes it. Whoever opened it puts focus back. `tall`: always the
 * same height, so a list getting shorter doesn't move the search box. */
export function Sheet({ label, tall = false, onClose, children }: {
  label: string; tall?: boolean; onClose: () => void; children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (el === null || el.open) return;
    if (typeof el.showModal === "function") el.showModal();
    else el.setAttribute("open", "");
  }, []);
  return (
    <dialog ref={dialog} aria-label={label} onClose={onClose}
            // Not closed by the browser: it would scroll the page to the box it gives focus back to.
            onCancel={(e) => { e.preventDefault(); onClose(); }}
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
            className={`fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none overflow-y-auto overscroll-contain
              bg-surface p-0 text-ink backdrop:bg-black/50 sm:mx-auto sm:max-w-md ${
              tall ? "h-[88dvh] max-h-none" : "max-h-[88dvh]"}`}>
      <div {...FOCUS_HOME}
           className="min-h-full border-t-[3px] border-ink px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {children}
      </div>
    </dialog>
  );
}

/** The same, beside the squad on a wide screen. */
export function Panel({ label, onClose, children }: {
  label: string; onClose: () => void; children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) onClose(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <section {...FOCUS_HOME} aria-label={label} className="border-t-[3px] border-rule-strong bg-surface px-4 py-3">
      {children}
    </section>
  );
}
