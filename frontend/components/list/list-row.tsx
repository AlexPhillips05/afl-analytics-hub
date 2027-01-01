"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { memo, useEffect, useRef, useState } from "react";

import { ByeTag } from "@/components/bye-tag";
import { ClubChip } from "@/components/club-swatch";
import { ruled, num } from "@/components/fantasy-board";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { GripIcon } from "@/components/list/grip-icon";
import { MarkGlyph, MarkIcon } from "@/components/list/mark-icon";
import { PIN_EDGE } from "@/components/pin-edge";
import { adpOf, type AdpPlatform } from "@/lib/adp";
import { formatVorp, PHONE_NAME_BUDGET, positionTags, shortName } from "@/lib/fantasy";
import { MARK_LABELS } from "@/lib/list/marks";
import { type ListLine, posRankLabel } from "@/lib/list/ranks";
import type { Mark } from "@/lib/list/types";
import { team } from "@/lib/teams";

const DASH = "–";

/** The rank cell: pinned at the left on phones (with the strip to its left painted): 44px there, 56px from 640px. */
export const RANK_CELL = `w-11 min-w-11 pr-1 sm:w-14 sm:min-w-14 sm:pr-1 max-sm:sticky max-sm:left-0 max-sm:z-[2] max-sm:bg-ground ${PIN_EDGE}`;
/** A row under the pointer: every cell (the pinned ones too) on an opaque 5% ink tint over the ground, so the row
 * reads as one thing to grab. Hover-capable pointers only (Tailwind's hover); the handle inks with it. */
const ROW_HOVER = "hover:[&>*]:bg-[color-mix(in_srgb,var(--ink)_5%,var(--ground))]";
/** The player cell: pinned beside the rank box on phones (offset by its 44px), at the left edge from 640px. */
export const PLAYER_CELL = "sticky left-0 z-[2] bg-ground max-sm:left-11";
/** Side padding of the position and projected average cells: tight on phones, so the average shows without scrolling. */
export const TIGHT = "px-1 sm:px-2";
const one = (v: number | null | undefined) => (v === null || v === undefined ? DASH : v.toFixed(1));

/** Whether the main pointer is a finger: then press-and-hold anywhere on the row lifts it. Read once by the list (not
 * per row: hundreds of rows each listening to the same media query slowed the page). */
export function useCoarsePointer(): boolean {
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const query = window.matchMedia("(pointer: coarse)");
    setCoarse(query.matches); // eslint-disable-line react-hooks/set-state-in-effect -- media queries exist only after mount
    const on = (e: MediaQueryListEvent) => setCoarse(e.matches);
    query.addEventListener("change", on);
    return () => query.removeEventListener("change", on);
  }, []);
  return coarse;
}

function RankInput({ id, name, rank, onRank }: {
  id: string; name: string; rank: number | null; onRank: (id: string, rank: number) => void;
}) {
  // What is typed, until Enter or leaving the box applies it (Esc drops it).
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const commit = () => {
    const n = Number(draft);
    setDraft(null);
    if (cancelled.current) { cancelled.current = false; return; }
    if (draft !== null && draft !== "" && Number.isInteger(n) && n >= 1 && n !== rank) onRank(id, n);
  };
  return (
    <input type="number" inputMode="numeric" min={1} aria-label={`Rank of ${name}`} disabled={rank === null}
           value={rank === null ? "" : (draft ?? String(rank))}
           onChange={(e) => setDraft(e.target.value)} onBlur={commit}
           onKeyDown={(e) => {
             if (e.key === "Enter") commit();
             if (e.key === "Escape") { cancelled.current = true; setDraft(null); e.currentTarget.blur(); }
           }}
           className="cond h-7 w-10 pointer-coarse:h-10 sm:w-12 [appearance:textfield] border-[1.5px] border-rule bg-surface px-1 text-right sm:px-1.5
             text-[1.0625rem] leading-none text-ink tabular-nums transition-colors duration-150 hover:border-rule-strong
             focus:border-rule-strong disabled:border-transparent disabled:bg-transparent disabled:text-muted
             focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus
             [&::-webkit-inner-spin-button]:appearance-none" />
  );
}

/** "New": a player added to the list since it was last opened (an ink outline, never fluoro: it isn't the model). */
export const NewTag = () => (
  <span className="cond inline-flex h-5 items-center px-1.5 text-xs leading-none tracking-wider ring-[1.5px] ring-ink ring-inset">
    New
  </span>
);

/** The player's name: on phones a long one takes its initial ("J. Dawson"), as on the Rankings board. */
function Name({ name }: { name: string }) {
  const short = shortName(name);
  if (short === name) return <>{name}</>;
  return (
    <>
      <span aria-hidden="true" className={`sm:hidden ${short.length > PHONE_NAME_BUDGET ? "text-[0.8125rem]" : ""}`}>{short}</span>
      <span aria-hidden="true" className="hidden sm:inline">{name}</span>
      <span className="sr-only">{name}</span>
    </>
  );
}

type RowProps = {
  line: Extract<ListLine, { kind: "player" }>; platform: AdpPlatform; isNew: boolean; flash: boolean; lastSeason: number;
  coarse: boolean; onRank: (id: string, rank: number) => void; onAddTier: (id: string) => void;
  onMark: (id: string, mark: Mark) => void; onRemove: (id: string) => void;
  /** Opens the player's options (touch screens: also by holding the row, components/list/use-hold.ts). */
  onOptions: (id: string) => void;
  /** The list is shown sorted by a column: no drag handle and no "+ Tier" (the order shown isn't the list's). */
  fixed: boolean;
  /** His club's bye ("Bye 14"), when the list shows byes. */
  bye: string | null;
};

/**
 * One player on the list: rank box, then the pinned cell (drag handle, chip, name), then (with a mouse) hot, cold and "+ Tier" on the hovered
 * row, and his figures. Touch screens have no such column: holding the row opens the same choices.
 * Memoised, with callbacks that take his id, so a change elsewhere in the list doesn't re-render every row. dnd-kit
 * re-renders every sortable row when a drag starts, so the row is split: this thin part takes the drag state and the
 * memoised cells below skip that re-render.
 */
export const ListRow = memo(function ListRow(props: RowProps) {
  const { line, flash, coarse, fixed } = props;
  const { id, name } = line.entry;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const muted = line.row === null ? "text-muted" : "";
  return (
    <tr ref={setNodeRef} data-player={id} aria-label={name} {...(coarse && !fixed ? listeners : {})}
        style={{ transform: CSS.Transform.toString(transform), transition }}
        className={`group ${ROW_HOVER} ${isDragging ? "opacity-40" : ""} ${muted} ${coarse ? "touch-manipulation select-none" : ""} ${
          flash ? "row-flash" : ""}`}>
      <RowCells {...props} handleRef={setActivatorNodeRef} handle={attributes} listeners={listeners} />
    </tr>
  );
}, (a, b) => a.platform === b.platform && a.isNew === b.isNew && a.flash === b.flash && a.lastSeason === b.lastSeason
  && a.coarse === b.coarse && a.fixed === b.fixed && a.bye === b.bye && a.onRank === b.onRank && a.onAddTier === b.onAddTier
  && a.onMark === b.onMark && a.onOptions === b.onOptions && a.onRemove === b.onRemove && sameLine(a.line, b.line));

type CellProps = RowProps & {
  handleRef: (el: HTMLElement | null) => void;
  handle: ReturnType<typeof useSortable>["attributes"]; listeners: ReturnType<typeof useSortable>["listeners"];
};

/** A row's cells. dnd-kit keeps the handle's ref, attributes and listeners stable for rows not being dragged. */
const RowCells = memo(function RowCells({ line, platform, isNew, lastSeason, onRank, onAddTier, onMark, onOptions, onRemove, handleRef,
  handle, listeners, fixed, bye, coarse }: CellProps) {
  const { id, name } = line.entry;
  const row = line.row;
  const off = row === null;
  const mark = line.entry.mark;
  return (
    <>
      {/* Phones pin the rank box with the player cell, so the user's rank stays in view as the row scrolls to ADP. */}
      <td className={`${ruled} ${RANK_CELL} py-1 pl-0 text-right`}><RankInput id={id} name={name} rank={line.rank} onRank={onRank} /></td>
      <th scope="row" className={`${ruled} ${PLAYER_CELL} py-1 pr-2 pl-0 text-left font-normal`}>
        <span className="flex w-[10rem] items-center gap-1.5 sm:w-auto sm:min-w-[11.5rem] sm:gap-2 lg:min-w-[13.5rem]">
          {/* The handle leads the pinned cell, so it stays in reach when the row scrolls sideways. */}
          <button type="button" ref={handleRef} data-grip="" aria-label={`Move ${name}`} {...handle} {...listeners}
                  // While sorted the handle keeps its room (names stay in one column) but can't be used or reached.
                  disabled={fixed} tabIndex={fixed ? -1 : handle.tabIndex} aria-hidden={fixed || undefined}
                  className={`${fixed ? "invisible" : ""} -mr-1 flex size-6 shrink-0 pointer-coarse:-ml-2 pointer-coarse:h-10 pointer-coarse:w-8 cursor-grab touch-none items-center justify-center text-muted
                    transition-colors duration-150 group-hover:text-ink hover:text-ink active:cursor-grabbing
                    focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus`}>
            <GripIcon className="size-4" />
          </button>
          {/* The board's Club Chip; an off-board player keeps the chip's room so names stay in one column. */}
          {row ? <ClubChip club={team(row.team)} title={team(row.team).name} /> : <span aria-hidden="true" className="w-9 shrink-0" />}
          <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className={`text-sm leading-[1.125rem] font-semibold ${off ? "text-muted" : ""}`}><Name name={name} /></span>
            {isNew ? <NewTag /> : null}
            {off ? <span className="text-xs text-muted">Not on the board</span> : null}
          </span>
          {mark ? <span className="shrink-0 max-sm:-mr-2 max-sm:-ml-1"><MarkIcon mark={mark} /></span> : null}
          {/* Holding a row isn't possible with a screen reader, so the same options have a button there. */}
          {coarse ? <button type="button" className="sr-only" onClick={() => onOptions(id)}>Options for {name}</button> : null}
        </span>
      </th>
      {/* Shown on the hovered or focused row, so it doesn't repeat down every row. */}
      {coarse ? null : (
        <td className={`${ruled} py-1`}>
          <span className="flex items-center opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-within:opacity-100">
            {(["hot", "cold"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mark === m} aria-label={`${MARK_LABELS[m]}: ${name}`}
                      title={mark === m ? `Clear ${MARK_LABELS[m].toLowerCase()}` : `Mark ${MARK_LABELS[m].toLowerCase()}`}
                      onClick={() => onMark(id, m)}
                      className="flex size-6 items-center justify-center aria-pressed:ring-[1.5px] aria-pressed:ring-ink aria-pressed:ring-inset
                        hover:bg-[color-mix(in_srgb,var(--ink)_10%,transparent)]
                        focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus">
                <MarkGlyph mark={m} />
              </button>
            ))}
            {fixed ? null : (
              <button type="button" aria-label={`Add tier break after ${name}`} title="Add a tier break after this player"
                      onClick={() => onAddTier(id)}
                      className="flex h-6 items-center px-1.5 text-xs font-semibold whitespace-nowrap text-muted
                        transition-colors duration-150 hover:text-ink
                        focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus">
                + Tier
              </button>
            )}
          </span>
        </td>
      )}
      <td className={`${ruled} ${TIGHT} py-1`}>
        {row ? (
          <span className="flex items-center gap-1.5"><FantasyPositionTags positions={positionTags(row)} /><ByeTag label={bye} /></span>
        ) : (
          <button type="button" aria-label={`Remove ${name}`} onClick={() => onRemove(id)}
                  className="inline-flex h-6 items-center pointer-coarse:h-10 text-xs font-semibold text-muted underline
                    underline-offset-[0.2em] transition-colors duration-150 hover:text-ink
                    focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
            Remove
          </button>
        )}
      </td>
      <td className={`${ruled} ${TIGHT} py-1 text-right whitespace-nowrap tabular-nums`}>{row ? <span className="cond text-lg leading-none">{one(row.expected_season_avg)}</span> : ""}</td>
      <td className={`${ruled} px-2 py-1 text-sm whitespace-nowrap`}>
        {line.posRanks.length > 0 ? <span>{line.posRanks.map(posRankLabel).join(" · ")}</span> : null}
      </td>
      <td className={num}>{row ? row.expected_games_remaining.toFixed(1) : ""}</td>
      <td className={num}>{row ? Math.round(row.expected_season_total).toLocaleString("en-AU") : ""}</td>
      <td className={num}>{row ? formatVorp(row.vorp) : ""}</td>
      <td className={num} title={row ? `${lastSeason} average` : undefined}>{row ? one(row.last_season_avg) : ""}</td>
      <td className={num}>{row ? one(adpOf(row, platform)) : ""}</td>
    </>
  );
}, (a, b) => a.platform === b.platform && a.isNew === b.isNew && a.lastSeason === b.lastSeason && a.fixed === b.fixed && a.bye === b.bye
  && a.coarse === b.coarse && a.onMark === b.onMark && a.onOptions === b.onOptions && a.onRank === b.onRank
  && a.onAddTier === b.onAddTier && a.onRemove === b.onRemove && a.handleRef === b.handleRef && a.handle === b.handle
  && a.listeners === b.listeners && sameLine(a.line, b.line));

type PlayerLine = Extract<ListLine, { kind: "player" }>;
/** Lines are rebuilt on every change to the list; a row re-renders only when what it shows has changed. */
function sameLine(a: PlayerLine, b: PlayerLine): boolean {
  return a.entry === b.entry && a.row === b.row && a.rank === b.rank && a.tier === b.tier
    && a.posRanks.length === b.posRanks.length
    && a.posRanks.every((p, i) => p.position === b.posRanks[i].position && p.rank === b.posRanks[i].rank && p.tied === b.posRanks[i].tied);
}
