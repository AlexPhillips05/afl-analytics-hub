"use client";

import { useEffect, useRef } from "react";

import { ClubChip } from "@/components/club-swatch";
import { CrossIcon } from "@/components/icons";
import { MarkGlyph } from "@/components/list/mark-icon";
import { MARK_LABELS } from "@/lib/list/marks";
import type { Mark } from "@/lib/list/types";
import { team } from "@/lib/teams";

const CHOICE = "flex h-12 w-full items-center gap-3 px-3 text-left text-base font-semibold ring-[1.5px] ring-inset ring-rule "
  + "aria-pressed:ring-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * A player's options on a touch screen, from the bottom of it: mark him hot or cold (the same one again clears it), or
 * add a tier break below him (`onAddTier` absent: the list is sorted, so its tiers aren't shown). A modal dialog: Esc,
 * the cross or a tap outside closes it, and focus returns to where it was.
 */
export function PlayerSheet({ name, club, mark, onMark, onAddTier, onClose }: {
  name: string; club?: string; mark?: Mark; onMark: (mark: Mark) => void; onAddTier?: () => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (el === null || el.open) return;
    if (typeof el.showModal === "function") el.showModal();
    else el.setAttribute("open", "");
  }, []);
  return (
    <dialog ref={dialog} aria-label={`Options for ${name}`} onClose={onClose} onCancel={onClose}
            onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
            className="fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none bg-surface p-0 text-ink backdrop:bg-black/50 sm:mx-auto sm:max-w-md">
      <div className="flex flex-col gap-2 border-t-[3px] border-ink px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="flex items-center gap-2">
          {club ? <ClubChip club={team(club)} title={team(club).name} /> : null}
          <h2 className="min-w-0 grow text-base font-semibold">{name}</h2>
          <button type="button" aria-label="Close" onClick={onClose}
                  className="-mr-2 flex size-10 shrink-0 items-center justify-center text-muted focus-visible:outline-2 focus-visible:outline-focus">
            <CrossIcon />
          </button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(["hot", "cold"] as const).map((m) => (
            <button key={m} type="button" aria-pressed={mark === m} className={CHOICE} onClick={() => { onMark(m); onClose(); }}>
              <MarkGlyph mark={m} className="size-5" />
              {mark === m ? `Clear ${MARK_LABELS[m].toLowerCase()}` : MARK_LABELS[m]}
            </button>
          ))}
        </div>
        {onAddTier ? (
          <button type="button" className={CHOICE} onClick={() => { onAddTier(); onClose(); }}>Add tier break below</button>
        ) : null}
      </div>
    </dialog>
  );
}
