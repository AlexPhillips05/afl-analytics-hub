"use client";

import { useMemo, useState } from "react";

import { CLOSE_BUTTON } from "@/components/classic/buttons";
import { LINE_NAMES, SLOT_ONE } from "@/components/classic/labels";
import { addLabel } from "@/components/classic/player-box";
import { byAverage, PlayerPicker } from "@/components/classic/player-picker";
import type { SquadControl } from "@/components/classic/use-squad";
import { CrossIcon } from "@/components/icons";
import type { ClassicSquadBoard } from "@/lib/api";
import { money } from "@/lib/classic";
import { adder } from "@/lib/classic-squad/state";
import type { Slot } from "@/lib/classic-squad/types";

/** Everyone who fits an empty place and can be paid for, by projected average. It stays open until the line is full. */
export function AddPlayer({ board, squad, slot, beside, onClose, onAdd }: {
  board: ClassicSquadBoard; squad: SquadControl; slot: Slot;
  /** Beside the squad, not a sheet over it: it moves focus to the search box itself, and the status line, in reach of
   * a screen reader there, says what was added. */
  beside: boolean;
  onClose: () => void; onAdd: (id: string) => void;
}) {
  const [added, setAdded] = useState<string | null>(null);
  const { shown, state: { edits }, figures, empty } = squad;
  const fits = useMemo(() => {
    const problem = adder(board, shown ?? { slots: {} }, slot);
    return byAverage(board.players.filter((p) => problem(p.player_id) === null), edits);
  }, [board, edits, shown, slot]);
  const open = empty.filter((s) => s === slot).length;
  const places = slot === "UTIL" ? 1 : board.rules.squad[slot];
  const left = board.rules.cap - (figures?.cost ?? 0);
  const line = slot === "UTIL" ? "Utility" : LINE_NAMES[slot];
  return (
    <>
      <div className="flex items-start gap-2">
        <h2 tabIndex={-1} className="cond min-w-0 grow text-xl leading-7 outline-none [word-spacing:0.12em]">
          {addLabel(slot)}
        </h2>
        <button type="button" aria-label="Close" title="Close" onClick={onClose} className={CLOSE_BUTTON}>
          <CrossIcon />
        </button>
      </div>
      <p className="mt-0.5 text-sm leading-5 text-muted">
        <span role={beside ? undefined : "status"}>
          {added ? `${added} added. ` : ""}{line}: {places - open} of {places} picked.
        </span>{" "}
        {left < 0 ? `You are ${money(-left)} over the cap.`
          : `${money(left)} left for ${empty.length} ${empty.length === 1 ? "place" : "places"}; `
            + "dearer players aren't listed."}
      </p>
      <PlayerPicker
        players={fits} verb="Add" focus={beside ? slot : null} height="xl:max-h-[27rem] xl:overflow-y-auto"
        nobody={(search) => (search ? `Nobody you can add here matches “${search}”.`
          : `No ${SLOT_ONE[slot]} costs ${money(Math.max(left, 0))} or less.`)}
        onPick={(p) => { setAdded(p.name); onAdd(p.player_id); }}
      />
    </>
  );
}
