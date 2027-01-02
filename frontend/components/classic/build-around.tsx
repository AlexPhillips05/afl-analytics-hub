"use client";

import { useMemo } from "react";

import { CLOSE_BUTTON } from "@/components/classic/buttons";
import { byAverage, PlayerPicker } from "@/components/classic/player-picker";
import type { SquadControl } from "@/components/classic/use-squad";
import { CrossIcon } from "@/components/icons";
import type { ClassicSquadBoard } from "@/lib/api";

export const BUILD_AROUND = "Build around a player";

/** Anyone priced who isn't in our squad, whatever his price or line: choosing him locks him, and ours is solved again
 * around him. `onClose`: it is a sheet; beside the squad it is always there. */
export function BuildAround({ board, squad, onClose, onPick }: {
  board: ClassicSquadBoard; squad: SquadControl; onClose?: () => void; onPick: (id: string) => void;
}) {
  const { shown, state: { edits, locked } } = squad;
  const others = useMemo(() => byAverage(
    board.players.filter((p) => !(p.player_id in (shown?.slots ?? {})) && !locked.includes(p.player_id)), edits),
  [board, edits, locked, shown]);
  return (
    <>
      <div className="flex items-start gap-2">
        <h2 tabIndex={-1} className="cond min-w-0 grow text-xl leading-7 outline-none [word-spacing:0.12em]">
          {BUILD_AROUND}
        </h2>
        {onClose ? (
          <button type="button" aria-label="Close" title="Close" onClick={onClose} className={CLOSE_BUTTON}>
            <CrossIcon />
          </button>
        ) : null}
      </div>
      <p className="mt-0.5 text-sm leading-5 text-muted">
        Choose someone we left out. He is locked in, and we pick the best squad with him.
      </p>
      <PlayerPicker players={others} verb="Build around" height="xl:h-56 xl:overflow-y-auto"
                    nobody={(search) => (search ? `Nobody else matches “${search}”.` : "Everyone is in the squad.")}
                    onPick={(p) => onPick(p.player_id)} />
    </>
  );
}
