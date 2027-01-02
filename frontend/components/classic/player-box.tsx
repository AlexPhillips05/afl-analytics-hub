import { ChangeValue } from "@/components/change-value";
import { SLOT_ONE } from "@/components/classic/labels";
import { LockIcon, PencilIcon, TossUpIcon } from "@/components/icons";
import { money, moneyChange } from "@/lib/classic";
import { changeOf, type Show, statName, STATS } from "@/lib/classic-squad/show";
import type { Slot } from "@/lib/classic-squad/types";
import type { Box } from "@/lib/classic-squad/view";
import { readableTextOn } from "@/lib/color";
import { hasGuernsey, SMALLER_ON_CAP } from "@/lib/guernsey";
import { TEAMS } from "@/lib/teams";

const POSITION_FILL: Record<string, string> = {
  DEF: "bg-pos-def", MID: "bg-pos-mid", RUC: "bg-pos-ruc", FWD: "bg-pos-fwd",
};
export const NOT_IN_SIDE = "Not in the side";
/** On who a suggested trade would take out, and what it says to a screen reader. */
export const OUT = "Out?";
const OUT_SAID = "suggested trade out";

/** What a box's coloured edge says: captain, vice-captain, or his line's emergency. */
type Role = "C" | "VC" | "E";
const roleOf = (box: Box): Role | null => box.mark ?? (box.emergency ? "E" : null);
const ROLE_NAME = { C: "Captain", VC: "Vice-captain", E: "Emergency" };
const BOX_EDGE = {
  C: "shadow-[0_0_0_2.5px_var(--captain)]", VC: "shadow-[0_0_0_2.5px_var(--vice)]",
  E: "shadow-[0_0_0_2.5px_var(--emergency)]",
};
/** A light wash of the edge's colour inside it, so the box stands out on a light ground too. Less of it in dark mode,
 * where more would make the grey text hard to read. */
const TINT = "bg-[light-dark(color-mix(in_srgb,var(--edge)_18%,var(--surface)),color-mix(in_srgb,var(--edge)_13%,var(--surface)))]";
const KEY_EDGE = { C: "ring-captain", VC: "ring-vice", E: "ring-emergency" };
const EDGE = {
  C: "[--edge:var(--captain)]", VC: "[--edge:var(--vice)]", E: "[--edge:var(--emergency)]",
};

/** The edge, small: for the key and the panel's buttons. */
export function RoleEdge({ role }: { role: Role }) {
  return <span aria-hidden="true" className={`inline-block h-3.5 w-5 shrink-0 ring-[2.5px] ring-inset ${TINT} ${
    EDGE[role]} ${KEY_EDGE[role]}`} />;
}

/** The same edge and wash round a row of the list. */
export function rowEdge(box: Box): string {
  const role = roleOf(box);
  return role === null ? "" : `${EDGE[role]} [&>*]:bg-[light-dark(color-mix(in_srgb,var(--edge)_18%,var(--ground)),color-mix(in_srgb,var(--edge)_13%,var(--ground)))]
  [&>*]:shadow-[inset_0_2.5px_var(--edge),inset_0_-2.5px_var(--edge)]
  [&>*:first-child]:shadow-[inset_0_2.5px_var(--edge),inset_0_-2.5px_var(--edge),inset_2.5px_0_var(--edge)]
  [&>*:last-child]:shadow-[inset_0_2.5px_var(--edge),inset_0_-2.5px_var(--edge),inset_-2.5px_0_var(--edge)]`;
}

/** In the list, after a name: his role (said, as the row's edge shows it), locked, and the visitor's own
 * numbers. `out`: a suggested trade would take him out. */
export function BoxMarks({ box, out = false }: { box: Box; out?: boolean }) {
  const role = roleOf(box);
  return (
    <>
      {role ? <span className="sr-only">{ROLE_NAME[role]}</span> : null}
      {out ? <span className="sr-only">{OUT_SAID}</span> : null}
      {box.locked ? <LockIcon className="size-3 shrink-0" /> : null}
      {box.edited ? <PencilIcon className="size-3 shrink-0" /> : null}
    </>
  );
}

/** A name too long for its line is set in one of Archivo's own narrower widths, not cut off. How many letters fit at
 * full width, and the classes for each size of box (written out in full: Tailwind only finds whole class names). */
const NAME_SIZES = [
  { fits: 11.9, narrow: "[font-variation-settings:'wdth'_80]", narrowest: "[font-variation-settings:'wdth'_62]" },
  { fits: 11.3, narrow: "@max-[112px]:[font-variation-settings:'wdth'_80]",
    narrowest: "@max-[112px]:[font-variation-settings:'wdth'_62]" },
  { fits: 8.9, narrow: "@max-[90px]:[font-variation-settings:'wdth'_80]",
    narrowest: "@max-[90px]:[font-variation-settings:'wdth'_62]" },
];
function nameWidth(box: Box, letters: number): string {
  const line = letters + (box.locked ? 2.4 : 0);
  return NAME_SIZES.map(({ fits, narrow, narrowest }) => {
    return line <= fits ? "" : line * 0.92 <= fits ? narrow : narrowest;
  }).join(" ");
}

/** His name as the box has room for it: "J. Daicos"; without the initial where the surname is long;
 * and a long double surname as "W-Milera" in the narrowest box. */
function Name({ box }: { box: Box }) {
  const dot = box.short.indexOf(". ");
  const surname = dot < 0 ? box.short : box.short.slice(dot + 2);
  const initial = dot < 0 || surname.length > 12 ? "" : box.short.slice(0, dot + 2);
  const hyphen = surname.indexOf("-");
  const double = hyphen > 0 && surname.length > 11;
  const width = nameWidth(box, initial.length + surname.length);
  return (
    <span className={`truncate font-[650] ${width}`}>
      {initial ? <span className={surname.length > 10 ? "@max-[100px]:hidden" : ""}>{initial}</span> : null}
      {double && surname.length > 13
        ? <>{surname[0]}<span className="@max-[90px]:hidden">{surname.slice(1, hyphen)}</span>{surname.slice(hyphen)}</>
        : surname}
    </span>
  );
}

/** All a box says, as a sentence. `round`: the one on show. */
function label(box: Box, round: number | undefined, show: Show, out: boolean): string {
  const opponent = Object.values(TEAMS).find((t) => box.next?.endsWith(` ${t.code}`));
  const stat = STATS[show.stat].of(box);
  if (box.past) {
    const { projected, scored } = box.past;
    return [
      box.name, box.mark === "C" ? "captain" : box.mark === "VC" ? "vice-captain" : null, box.team.name,
      box.positions.map((p) => SLOT_ONE[p]).join(" and "),
      box.next === "Bye" ? "on a bye" : box.score !== null ? `${Math.round(box.score)} points scored in Round ${round}`
        : scored ? `didn't play in Round ${round}` : `Round ${round} score to come`,
      box.offFor === null ? null : `off for the emergency with ${Math.round(box.offFor)}% game time`,
      box.emergency ? "emergency" : null,
      projected === null ? null : `${Math.round(projected)} projected`, money(box.price),
    ].filter((x) => x !== null).join(", ");
  }
  const change = changeOf(box, show.price);
  return [
    box.name, box.mark === "C" ? "captain" : box.mark === "VC" ? "vice-captain" : null, box.team.name,
    box.positions.map((p) => SLOT_ONE[p]).join(" and "),
    box.notNamed ? "not in the side" : box.next === "Bye" ? "on a bye"
      : opponent ? `${box.next!.startsWith("v") ? "at home to" : "away to"} ${opponent.name}` : null,
    box.score === null ? null : `${Math.round(box.score)} points projected in Round ${round}`,
    box.chance === null || box.notNamed ? null : `${Math.round(box.chance * 100)}% to play`,
    `${money(box.price)}${change ? `, ${change > 0 ? "up" : "down"} ${money(Math.abs(change))} ${
      show.price === "next" ? `by the end of Round ${round}` : "last round"}` : ""}`,
    stat === null || show.stat === "plays" ? null : `${statName(show.stat, box)} ${stat}`,
    box.emergency ? "emergency" : null, out ? OUT_SAID : null, box.close ? "toss-up" : null,
    box.locked ? "locked" : null, box.edited ? "your numbers" : null,
  ].filter((x) => x !== null).join(", ");
}

/**
 * A player on the ground: his club's field capped by its guernsey, as on the tips' bars, his positions and what he
 * should score in the round on show as the jumper number (underlined once the visitor has changed his numbers), then
 * his name, that round's opponent, his price with the change chosen, and at the lower right the figure chosen. The
 * captain is edged and lightly tinted in orange, the vice-captain in blue, an emergency in purple. One button. It lays itself out by its own width: two lines under the field from 152px, three below that; the club's code shows from 138px
 * (146px beside two positions).
 */
export function PlayerBox({ box, round, show, selected, out = false, onOpen }: {
  box: Box; round: number | undefined; show: Show; selected: boolean;
  /** A suggested trade would take him out. */
  out?: boolean;
  /** Null: nothing to open, as on a round played. */
  onOpen: ((id: string) => void) | null;
}) {
  const { team: club, positions, notNamed } = box;
  const role = roleOf(box);
  const wide = box.score !== null && box.score >= 99.5;
  // First letters for three positions everywhere, for two under 112px, and for one only in the very smallest box beside
  // a three-figure score.
  const many = positions.length;
  const change = changeOf(box, show.price);
  const guess = box.past?.projected ?? null;
  const stat = box.offFor !== null ? `${Math.round(box.offFor)}% TOG` : box.past ? (guess === null ? null : `proj ${Math.round(guess)}`) : STATS[show.stat].of(box);
  return (
    <button
      type="button"
      data-box={box.id}
      aria-pressed={onOpen ? selected : undefined}
      aria-label={label(box, round, show, out)}
      title={role ? ROLE_NAME[role] : undefined}
      disabled={onOpen === null}
      onClick={() => onOpen?.(box.id)}
      className={`group @container relative block w-(--w) shrink-0 text-left transition-colors duration-150 ${
        role ? `${EDGE[role]} ${TINT}
          not-disabled:hover:bg-[light-dark(color-mix(in_srgb,var(--edge)_18%,var(--ground)),color-mix(in_srgb,var(--edge)_13%,var(--ground)))]`
          : "bg-surface not-disabled:hover:bg-ground"}
        focus-visible:z-[2] focus-visible:outline-2 focus-visible:outline-focus ${selected
          ? "z-[1] shadow-[0_0_0_3px_var(--ink)] focus-visible:outline-offset-[5px]"
          : `focus-visible:outline-offset-2 ${role ? BOX_EDGE[role]
            : "shadow-[inset_0_0_0_1px_var(--turf-line)]"}`}`}
    >
      {/* Over his guernsey, clear of the score and of the edge of the box above; the box stays as it was. */}
      {out ? (
        <span className="absolute -top-[5px] left-1 z-[1] bg-ink px-1 text-xs leading-[14px] font-semibold text-ground">
          {OUT}
        </span>
      ) : null}
      <span
        style={{ backgroundColor: club.colour, color: readableTextOn(club.colour) }}
        className="cond flex h-7 items-center gap-[3px] overflow-hidden pr-1 leading-none
          shadow-[inset_0_0_0_1px_var(--chip-edge)] @max-[120px]:pr-0.5 @min-[112px]:h-[34px] @min-[152px]:pr-1.5"
      >
        {hasGuernsey(club) ? (
          <span aria-hidden="true" data-guernsey={club.code} data-cap=""
                className={`mr-px h-full w-5 shrink-0 bg-center bg-no-repeat shadow-[inset_0_0_0_1px_var(--chip-edge)]
                  @max-[90px]:w-[17px] @max-[80px]:w-[15px] @min-[112px]:w-6 @min-[156px]:w-7 ${
                  SMALLER_ON_CAP.has(club.code) ? "bg-[length:80%_80%]" : "bg-[length:100%_100%]"}`}
                style={{ backgroundColor: club.colour }} />
        ) : <span aria-hidden="true" className="w-1 shrink-0" />}
        <span className={`hidden text-[15px] ${positions.length > 1 ? "@min-[146px]:block" : "@min-[138px]:block"}`}>
          {club.code}
        </span>
        <span className={`flex gap-[3px] @max-[80px]:gap-px ${many > 2 ? "@max-[112px]:gap-0.5" : ""}`}>
          {positions.map((p) => (
            <span key={p} className={`text-center text-xs leading-[15px] text-marker-ink ring-1 ring-pos-edge ring-inset ${
              many > 2 ? `px-[5px] ${wide ? "@max-[112px]:px-px" : "@max-[112px]:px-[3px]"}`
                : many > 1 ? "px-[3px] @max-[112px]:px-[5px] @max-[90px]:px-1 @max-[80px]:px-0.5" : "px-[3px]"} ${
              POSITION_FILL[p]}`}>
              {many > 2 ? p[0] : <>{p[0]}<span className={many > 1 ? "@max-[112px]:hidden" : wide ? "@max-[80px]:hidden" : ""}>
                {p.slice(1)}</span></>}
            </span>
          ))}
        </span>
        <span className={`ml-auto text-[22px] @max-[80px]:text-xl @min-[112px]:text-2xl @min-[152px]:text-[28px] ${
          box.edited ? "underline decoration-dashed decoration-2 underline-offset-[3px]" : ""}`}>
          {box.score === null ? "–" : Math.round(box.score)}
        </span>
      </span>
      <span className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-1 px-1 pt-[3px] pb-1 text-xs leading-[15px]
        whitespace-nowrap text-muted
        @min-[112px]:px-[7px] @min-[112px]:leading-4">
        <span className={`col-span-2 flex h-[15px] min-w-0 items-center gap-1 text-ink @min-[112px]:h-[18px]
          @min-[112px]:text-sm @min-[112px]:leading-[18px] ${
          notNamed ? "" : "@min-[152px]:col-span-1"}`}>
          <Name box={box} />
          {box.locked ? <LockIcon className="size-3 shrink-0" /> : null}
        </span>
        {notNamed ? (
          <span className="col-span-2 row-start-2 font-semibold text-ink @max-[90px]:[font-variation-settings:'wdth'_80]
            @min-[152px]:col-span-1 @min-[152px]:col-start-2">
            {NOT_IN_SIDE}
          </span>
        ) : (
          <span className="col-start-1 row-start-2 @max-[112px]:[font-variation-settings:'wdth'_80]
            @max-[90px]:[font-variation-settings:'wdth'_62] @min-[152px]:col-start-2 @min-[152px]:row-start-1
            @min-[152px]:self-center @min-[152px]:text-right @min-[152px]:text-[13px]">
            {box.next ?? ""}
          </span>
        )}
        <span className={`col-start-2 row-start-2 flex items-center gap-[3px] @max-[80px]:gap-px justify-self-end text-ink
          @max-[112px]:[font-variation-settings:'wdth'_80] @max-[90px]:[font-variation-settings:'wdth'_62]
          @min-[112px]:gap-1.5 ${
          notNamed ? "hidden @min-[152px]:flex" : ""}`}>
          {/* Before the stat, which so keeps its place at the edge. */}
          {box.close && !notNamed ? (
            <span title="Toss-up: somebody else would do nearly as well"><TossUpIcon className="size-3" /></span>
          ) : null}
          {stat === null ? null : (
            <span data-stat={box.past ? "projected" : show.stat} className="font-semibold"
                  title={box.offFor !== null ? "Time on ground: the emergency came on for him" : box.past ? "What we projected" : statName(show.stat, box)}>{stat}</span>
          )}
        </span>
        <span className="col-span-2 col-start-1 row-start-3 flex items-center gap-x-1
          @max-[112px]:[font-variation-settings:'wdth'_80] @max-[80px]:[font-variation-settings:'wdth'_62]
          @min-[112px]:gap-x-[7px] @min-[152px]:col-span-1
          @min-[152px]:row-start-2">
          {money(box.price)}
          {change === null ? null : <ChangeValue text={moneyChange(change)} />}
        </span>
      </span>
    </button>
  );
}

/** What an empty place's button does: "Add a defender", or "Add a utility player" for the place anyone can fill. */
export const addLabel = (slot: Slot) => `Add a ${SLOT_ONE[slot]}${slot === "UTIL" ? " player" : ""}`;

/** A place with nobody in it, the size of a box: a button to fill it. `onAdd`: null while our squad isn't here. */
export function EmptyBox({ slot, selected, onAdd }: {
  slot: Slot; selected: boolean; onAdd: ((slot: Slot) => void) | null;
}) {
  return (
    <div className="@container w-(--w) shrink-0">
      <button
        type="button"
        data-empty={slot}
        disabled={onAdd === null}
        aria-label={onAdd ? addLabel(slot) : "Empty place"}
        aria-pressed={selected}
        onClick={() => onAdd?.(slot)}
        className={`flex h-20 w-full flex-col items-center justify-center border-[1.5px] text-xs leading-4 text-ink
          transition-colors duration-150 not-disabled:hover:bg-surface focus-visible:outline-2
          focus-visible:outline-offset-2 focus-visible:outline-focus disabled:text-muted
          @min-[112px]:h-[91px] @min-[112px]:text-sm @min-[152px]:h-[75px]
          ${selected ? "border-solid border-ink bg-surface" : "border-dashed border-turf-line"}`}
      >
        {onAdd ? <><span className="font-semibold">Add</span><span>{SLOT_ONE[slot]}</span></> : "Empty"}
      </button>
    </div>
  );
}
