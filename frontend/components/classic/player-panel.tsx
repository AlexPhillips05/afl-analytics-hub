"use client";

import { useEffect, useId, useRef, useState } from "react";

import { CLOSE_BUTTON, PANEL_BUTTON, TEXT_BUTTON } from "@/components/classic/buttons";
import { NOT_IN_SIDE, RoleEdge } from "@/components/classic/player-box";
import { useAlternatives } from "@/components/classic/use-alternatives";
import type { SquadControl } from "@/components/classic/use-squad";
import { ClubChip } from "@/components/club-swatch";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { CrossIcon } from "@/components/icons";
import type { ClassicSquadBoard, ClassicSquadPlayer } from "@/lib/api";
import { money, owned } from "@/lib/classic";
import { signed } from "@/lib/classic-squad/report";
import { AVERAGE_MAX, validAverage, validChance } from "@/lib/classic-squad/state";
import { type Line, LINES, type Squad } from "@/lib/classic-squad/types";
import type { Box } from "@/lib/classic-squad/view";
import { team } from "@/lib/teams";

const typed = (text: string) => (/^\d+(\.\d+)?$|^\.\d+$/.test(text) ? Number(text) : NaN);

/** One of the visitor's numbers: kept on Enter or on leaving the field; emptied, ours is back. `onSave` gets the
 * number, or null for ours. What can't be used stays as typed, with the reason under the fields. */
function NumberField({ label, name, shown, unit, read, problem, onProblem, errorId, wrong, onSave }: {
  label: string; name: string; shown: string; unit?: string;
  read: (n: number) => number | null; problem: string; onProblem: (text: string | null) => void;
  errorId: string; wrong: boolean; onSave: (n: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const id = useId();
  const save = () => {
    if (draft === null) return;
    const text = draft.trim().replace(/%$/, "").trim();
    const value = text === "" ? null : read(typed(text));
    if (text !== "" && value === null) {
      onProblem(problem);
      return;
    }
    setDraft(null);
    onProblem(null);
    if (value === null ? shown !== "" : value !== read(typed(shown))) onSave(value);    // "90" is 90.0
  };
  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm text-muted">{label}</label>
      <span className="relative">
        <input
          id={id} type="text" inputMode="decimal" autoComplete="off" value={draft ?? shown} aria-label={name}
          aria-invalid={wrong} aria-describedby={wrong ? errorId : undefined}
          onChange={(e) => setDraft(e.target.value)} onBlur={save} onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape" && draft !== null) {        // the first Esc takes back the typing, not the panel
              e.preventDefault();
              setDraft(null);
              onProblem(null);
            }
          }}
          className={`h-10 border-[1.5px] bg-surface px-2 text-sm font-semibold text-ink tabular-nums
            transition-colors duration-150 hover:bg-ground focus-visible:outline-2 focus-visible:outline-offset-2
            focus-visible:outline-focus pointer-coarse:text-base xl:h-8 xl:pointer-coarse:h-10
            ${unit ? "w-[4.25rem] pr-6" : "w-[4.25rem]"} ${wrong ? "border-down" : "border-rule-strong"}`}
        />
        {unit ? (
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-sm
            text-muted">{unit}</span>
        ) : null}
      </span>
    </div>
  );
}

/** His average and chance of playing, ours until the visitor types their own. */
function Numbers({ player, squad }: { player: ClassicSquadPlayer; squad: SquadControl }) {
  const [wrong, setWrong] = useState<{ average?: string | null; chance?: string | null }>({});
  const errorId = useId();
  const edit = squad.state.edits[player.player_id];
  const on = player.games.filter((g) => g !== null);
  const ours = {
    average: player.avg === null ? "" : player.avg.toFixed(1),
    chance: on.length === 0 ? "" : String(Math.round((on.reduce((t, g) => t + g[0], 0) / on.length) * 100)),
  };
  const shown = {
    average: edit?.average === undefined ? ours.average : String(edit.average),
    chance: edit?.chance === undefined ? ours.chance : String(Number((edit.chance * 100).toFixed(1))),
  };
  // Both numbers go each time: an edit replaces the last one whole.
  const save = (next: { average?: number; chance?: number }) =>
    squad.act({ type: "edit", id: player.player_id, edit: { ...edit, ...next } });
  const field = (which: "average" | "chance") => ({
    shown: shown[which], errorId: `${errorId}-${which}`, wrong: Boolean(wrong[which]),
    onProblem: (text: string | null) => setWrong((was) => ({ ...was, [which]: text })),
  });
  const error = (which: "average" | "chance") => (
    <span id={`${errorId}-${which}`} role="alert" className="block font-semibold text-down">{wrong[which]}</span>
  );
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <NumberField {...field("average")} label="Average" name={`${player.name}'s average`}
                     read={(n) => (validAverage(n) ? n : null)}
                     problem={`An average is a number above 0, up to ${AVERAGE_MAX}.`}
                     onSave={(n) => save({ average: n ?? undefined })} />
        <NumberField {...field("chance")} label="Plays" name={`${player.name}'s chance of playing, percent`} unit="%"
                     read={(n) => (validChance(n / 100) ? n / 100 : null)}
                     problem="A chance of playing is from 0 to 100."
                     onSave={(n) => save({ chance: n ?? undefined })} />
      </div>
      {/* One line unless both are wrong, so what is under it doesn't move. */}
      <p className="mt-1.5 min-h-5 text-[13px] leading-5 text-muted">
        {error("average")}{error("chance")}
        {wrong.average || wrong.chance ? null : edit ? (
          <>
            Ours: {ours.average || "no average"}{ours.chance ? `, ${ours.chance}%` : ""}.{" "}
            <button type="button" className={TEXT_BUTTON}
                    onClick={() => squad.act({ type: "edit", id: player.player_id, edit: null })}>
              Use ours
            </button>
          </>
        ) : "Our numbers, until you type your own."}
      </p>
    </div>
  );
}

/** Six games from the round on show: who against, what he should score if he plays, his chance of playing, and where
 * his price should be once it is played. */
function NextGames({ board, player, box, at }: {
  board: ClassicSquadBoard; player: ClassicSquadPlayer; box: Box; at: number;
}) {
  if (box.games.length === 0) return null;
  const priced = box.changes.some((c) => c !== null);
  return (
    <table className="mt-2 w-full table-fixed border-collapse text-center text-xs leading-4">
      <caption className="pb-1 text-left text-[13px] leading-5 text-muted">
        Points if he plays, his chance of playing{priced ? ", his projected price after it" : ""}
      </caption>
      <thead>
        <tr className="text-muted">
          {box.games.map((_, i) => {
            const game = board.fixtures[player.team]?.[at + i];
            const round = board.rounds[at + i];
            return (
              <th key={round} scope="col" className="font-normal">
                <span className="block font-semibold"><span className="sr-only">Round </span>
                  <span aria-hidden="true">R</span>{round}</span>
                {game ? `${game.home ? "v" : "@"} ${team(game.opponent).code}` : "Bye"}
              </th>
            );
          })}
        </tr>
      </thead>
      <tbody>
        <tr className="text-sm leading-5 font-semibold">
          {box.games.map((g, i) => <td key={board.rounds[at + i]}>{g === null ? "–" : Math.round(g.score)}</td>)}
        </tr>
        <tr className="text-muted">
          {box.games.map((g, i) => (
            <td key={board.rounds[at + i]}>{g === null ? "" : `${Math.round(g.chance * 100)}%`}</td>
          ))}
        </tr>
        {priced ? (
          <tr className="text-ink">
            {box.games.map((_, i) => (
              <td key={board.rounds[at + i]}>{box.changes[i] == null ? "" : money(box.price + box.changes[i])}</td>
            ))}
          </tr>
        ) : null}
      </tbody>
    </table>
  );
}

/** Captain or vice-captain for the round on show. Ours until the visitor chooses; pressed again, or "Use ours", it is
 * ours again. */
function Captaincy({ squad, box, round }: { squad: SquadControl; box: Box; round: number }) {
  const { captains } = squad.state;
  const chosen = captains[round] ?? {};
  const plays = box.chance !== null && box.chance > 0;
  const mine = chosen.captain !== undefined || chosen.vice !== undefined;
  const choose = (which: "captain" | "vice") => squad.act({
    type: "captain", round, mark: which, id: chosen[which] === box.id ? null : box.id,
  });
  const button = (which: "captain" | "vice") => {
    const mark = which === "captain" ? "C" : "VC";
    return (
      <button type="button" aria-pressed={box.mark === mark} disabled={!plays} onClick={() => choose(which)}
              className={`${PANEL_BUTTON} gap-1.5 aria-pressed:bg-ground
                aria-pressed:shadow-[inset_0_0_0_1.5px_var(--ink)]`}>
        <RoleEdge role={mark} /> {which === "captain" ? "Captain" : "Vice"}
      </button>
    );
  };
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {button("captain")}{button("vice")}
      <span className="text-[13px] leading-5 text-muted">
        {mine ? (
          <button type="button" className={TEXT_BUTTON} onClick={() => squad.act({ type: "ourCaptains", round })}>
            Use ours
          </button>
        ) : `for Round ${round}`}
      </span>
    </div>
  );
}

/** On the interchange: his line's emergency for the round on show. Ours until the visitor chooses; pressed again it is
 * ours again. The utility can be any of his lines'. */
function EmergencyFor({ squad, box, round }: { squad: SquadControl; box: Box; round: number }) {
  const onBench = squad.view.utility?.id === box.id
    || squad.view.lines.some((l) => l.bench.some((b) => b?.id === box.id));
  if (!onBench || box.chance === null || box.chance <= 0) return null;
  const chosen = squad.state.emergencies[round] ?? {};
  const lines: Line[] = box.slot === "UTIL" ? LINES.filter((l) => box.positions.includes(l)) : [box.slot];
  const mine = lines.some((l) => chosen[l] === box.id);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {lines.map((line) => (
        <button key={line} type="button" aria-pressed={box.emergency === line}
                onClick={() => squad.act({ type: "emergency", round, line, id: chosen[line] === box.id ? null : box.id })}
                className={`${PANEL_BUTTON} gap-1.5 aria-pressed:bg-ground
                  aria-pressed:shadow-[inset_0_0_0_1.5px_var(--ink)]`}>
          <RoleEdge role="E" /> {lines.length > 1 ? `Emergency, ${line}` : "Emergency"}
        </button>
      ))}
      <span className="text-[13px] leading-5 text-muted">{mine ? "your choice" : `for Round ${round}`}</span>
    </div>
  );
}

/**
 * The open player: lock him, rule him out or remove him, give him your own numbers, or swap in one of the five who
 * would do best in his place. On the visitor's own squad there is nothing to lock, as it never changes by itself;
 * from Round 2 he can be kept out of the trades suggested for a team.
 */
export function PlayerPanel({ board, squad, box, at, focus, onClose, onSwap, onRemove }: {
  board: ClassicSquadBoard; squad: SquadControl; box: Box;
  /** The round on show: its place in board.rounds. */
  at: number;
  /** Move to his name when he opens (the sheet sees to its own focus). */
  focus: boolean;
  onClose: () => void; onSwap: (slots: Squad["slots"], id: string) => void; onRemove: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { id } = box;
  useEffect(() => { if (focus) heading.current?.focus({ preventScroll: true }); }, [focus, id]);
  const byId = new Map(board.players.map((p) => [p.player_id, p]));
  const player = byId.get(id)!;
  const others = useAlternatives(squad, id);
  const out = squad.state.out.includes(id);
  const kept = squad.stage === "team" && squad.state.hold.includes(id);
  const act = (type: "lock" | "unlock" | "ruleOut" | "allow") => squad.act({ type, id });
  const counted = squad.setting.money > 0 && board.ahead !== null;
  const pick = box.notNamed ? NOT_IN_SIDE : box.locked ? "Locked" : kept ? "Keeping"
    : !squad.swapsKnown ? null : box.close ? "Toss-up" : box.clear ? "Clear" : null;
  return (
    <>
      <div className="flex items-start gap-2">
        <span className="flex h-7 shrink-0 items-center"><ClubChip club={box.team} title={box.team.name} /></span>
        <h2 ref={heading} tabIndex={-1} className="cond min-w-0 grow text-xl leading-7 outline-none
          [word-spacing:0.12em]">{box.name}</h2>
        <button type="button" aria-label="Close" title="Close" onClick={onClose} className={CLOSE_BUTTON}>
          <CrossIcon />
        </button>
      </div>
      <p className="mt-1 flex items-center gap-2 text-sm leading-5 text-muted">
        <FantasyPositionTags positions={box.positions} />
        <span>{money(box.price)}</span>
        {box.owned === null ? null : <span>Owned by {owned(box.owned)}</span>}
        <span className="ml-auto">{pick}</span>
      </p>
      <div className="mt-2.5 flex gap-2">
        {squad.ours ? (
          <>
            <button type="button" className={PANEL_BUTTON} onClick={() => act(box.locked ? "unlock" : "lock")}>
              {box.locked ? "Unlock" : "Lock"}
            </button>
            <button type="button" className={PANEL_BUTTON} disabled={out} onClick={() => act("ruleOut")}>
              Rule out
            </button>
          </>
        ) : squad.stage === "team" ? (
          <button type="button" className={PANEL_BUTTON} onClick={() => act(kept ? "unlock" : "lock")}>
            {kept ? "Stop keeping" : "Keep"}
          </button>
        ) : null}
        <button type="button" className={PANEL_BUTTON} onClick={onRemove}>Remove</button>
      </div>
      {board.rounds[at] === undefined ? null : (
        <>
          <Captaincy squad={squad} box={box} round={board.rounds[at]} />
          <EmergencyFor squad={squad} box={box} round={board.rounds[at]} />
        </>
      )}
      <Numbers key={id} player={player} squad={squad} />
      <NextGames board={board} player={player} box={box} at={at} />
      <h3 className="mt-4 text-sm leading-5">
        <b className="font-semibold">Instead of him</b>{" "}
        <span className="text-muted">points a round{counted ? ", money counted" : ""}</span>
      </h3>
      <div aria-busy={others === null} className="mt-1 min-h-[17rem] xl:min-h-[15rem]">
        {others === null ? <p className="py-2 text-sm text-muted">Working it out…</p>
          : others.length === 0 ? (
            <p className="py-2 text-sm text-muted">Nobody else who fits costs little enough.</p>
          ) : (
            <ul>
              {others.map((a) => {
                const p = byId.get(a.id)!;
                const saved = Math.round(a.money / 1000) * 1000;
                return (
                  <li key={a.id} className="flex items-center gap-2 border-t border-rule py-1.5">
                    <span className="min-w-0 grow">
                      <b className="block text-sm leading-[18px] font-semibold">{p.name}</b>
                      <span className="mt-0.5 flex items-center gap-1.5 text-[13px] leading-5 text-muted">
                        <ClubChip club={team(p.team)} title={team(p.team).name} /> {money(p.price)}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-sm leading-[18px]">
                      <span className="font-semibold">{signed(a.total)}</span>
                      <span className="mt-0.5 block text-[13px] leading-5 text-muted">
                        {saved === 0 ? "same price" : `${money(Math.abs(saved))} ${saved > 0 ? "saved" : "more"}`}
                      </span>
                    </span>
                    <button type="button" aria-label={`Swap in ${p.name}`} className={PANEL_BUTTON}
                            onClick={() => onSwap(a.slots, a.id)}>
                      Swap in
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
      </div>
    </>
  );
}
