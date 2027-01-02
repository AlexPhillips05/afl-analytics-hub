import { ChangeValue } from "@/components/change-value";
import { ClubChip } from "@/components/club-swatch";
import { linkClass } from "@/components/fantasy-board";
import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { ChevronIcon } from "@/components/icons";
import Link from "@/components/link";
import { Notice } from "@/components/notice";
import { PIN_EDGE } from "@/components/pin-edge";
import { SortArrow } from "@/components/sort-arrow";
import { TopScrollbar } from "@/components/top-scrollbar";
import { PlayerName } from "@/components/trends-table";
import type { ClassicAhead, ClassicBoard, ClassicPlayer } from "@/lib/api";
import {
  CLASSIC_PAGE, classicHref, type ClassicParams, type ClassicSort, money, moneyChange, owned, shownParams,
} from "@/lib/classic";
import { team } from "@/lib/teams";
import { rankingsPlayerHref } from "@/lib/trends";

// pt-1: room for the focus ring, which the scroll box would clip at its top edge.
const head = "border-b border-rule pt-1 pb-2 align-bottom text-xs font-semibold tracking-wide uppercase text-muted "
  + "xl:whitespace-nowrap";
const ruled = "border-b border-rule";
const num = `${ruled} px-1.5 py-1.5 sm:px-1 xl:px-2 text-right tabular-nums whitespace-nowrap`;
const AHEAD_SORTS = ["ahead0", "ahead1"] as const;
const one = (n: number | null) => (n === null ? "–" : n.toFixed(1));
/** "+13.0", "−12.0"; a gap that prints as nothing has no sign. */
function signed(n: number | null): string {
  if (n === null) return "–";
  const size = Math.abs(n).toFixed(1);
  return `${size === "0.0" ? "" : n > 0 ? "+" : "−"}${size}`;
}

function Head({ label, sort, params, className = "text-right", title }: {
  label: string; sort: ClassicSort; params: ClassicParams; className?: string; title?: string;
}) {
  const on = params.sort === sort;
  const dir = on ? (params.dir === "desc" ? "asc" : "desc") : sort === "player" ? "asc" : "desc";
  return (
    <th scope="col" title={title} aria-sort={on ? (params.dir === "asc" ? "ascending" : "descending") : undefined}
        className={`${head} px-1.5 sm:px-1 xl:px-2 ${className}`}>
      <Link href={classicHref(params, { sort, dir })} scroll={false}
            className={`${on ? "text-ink" : ""} hover:text-ink focus-visible:outline-2 focus-visible:outline-focus`}>
        {label}{on ? <SortArrow dir={params.dir} /> : null}
      </Link>
    </th>
  );
}

/** A projected price and its change, with the range it should land in 8 times in 10 under it (no hover on touch). */
function AheadCell({ ahead, sorted }: { ahead: ClassicAhead | null | undefined; sorted: boolean }) {
  if (!ahead) return <td className={num}>–</td>;
  // Hardly expected to play: the average of a few big rises would sit above a range that is all one price.
  const flat = money(ahead.low) === money(ahead.high);
  const range = flat ? "Likely unchanged" : `${money(ahead.low)}–${money(ahead.high)}`;
  return (
    <td className={num}>
      {money(ahead.price)} <span className={sorted ? "font-semibold" : "text-xs"}><ChangeValue text={moneyChange(ahead.change)} /></span>
      {/* A label, not sr-only text: hidden text in a cell scrolled out of view widens the whole page. */}
      <span role="img" aria-label={flat ? range : `Range ${range}`} className="block text-xs leading-4 text-muted">{range}</span>
    </td>
  );
}

/** What the columns mean, above the table: their titles don't show on touch screens. */
const KEY = [
  ["Priced at", "is the average his price stands for."],
  ["Proj avg", "is our projected average over the games he has left."],
  ["Games", "is how many we expect him to play from here."],
  ["Breakeven", "is the score he needs in his next game to keep his price."],
  ["Owned", "is the share of AFL Fantasy teams that have him."],
  ["Price after", "is our projected price once that round is played, averaged over our simulated seasons, with the change from "
    + "today. Sorting goes by the change."],
] as const;

/** One row per player: AFL Fantasy's price, what it stands for, and where we think both are going. */
export function ClassicTable({ board, players, params }: {
  board: ClassicBoard; players: ClassicPlayer[]; params: ClassicParams;      // players: filtered and sorted, every row
}) {
  if (players.length === 0) {
    return (
      <Notice title={params.q ? `No ${params.pos ? `${params.pos} ` : ""}players match “${params.q}”` : "No players at that position"}>
        <Link href={classicHref(params, { q: undefined, pos: undefined })} className={linkClass}>
          Show every player
        </Link>
      </Notice>
    );
  }
  const shown = params.q ? players : players.slice(0, params.limit);
  // A column nobody has a figure for is left out (no price has moved yet, or the formula's figures are switched off).
  const has = (figure: (p: ClassicPlayer) => unknown) => board.players.some((p) => figure(p) != null);
  const moved = has((p) => p.last_change);
  const pricedAt = has((p) => p.priced_at);
  const averages = has((p) => p.avg);
  const values = has((p) => p.value);
  const games = has((p) => p.games);
  const breakevens = has((p) => p.breakeven);
  const owners = has((p) => p.owned);
  const ahead = board.ahead.map((round, i) => ({ round, i })).filter(({ i }) => has((p) => p.ahead[i]));
  const sorted = shownParams(board.players, params);
  return (
    <>
      <details className="group max-w-[72ch] text-xs leading-5 text-muted">
        <summary className="inline-flex min-h-8 cursor-pointer list-none items-center gap-2 font-semibold hover:underline
          focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus
          [&::-webkit-details-marker]:hidden">
          <ChevronIcon className="size-3 shrink-0 -rotate-90 transition-transform duration-150 group-open:rotate-0" />
          What the columns mean
        </summary>
        <ul className="flex flex-col gap-1 pb-2">
          {KEY.filter(([label]) => ({ "Priced at": pricedAt, "Proj avg": averages, Games: games, Breakeven: breakevens,
            Owned: owners,
            "Price after": ahead.length > 0 })[label]).map(([label, text]) => (
            <li key={label}><strong className="font-semibold text-ink">{label}</strong>{" "}{text}</li>
          ))}
        </ul>
      </details>
      {/* As Fantasy data: from 1024px the table scrolls within itself with its heads pinned. */}
      <TopScrollbar edge="-mx-4 sm:mx-0"
                    className="-mx-4 overflow-x-auto px-4 pb-2 max-sm:scroll-pl-[8.75rem] sm:mx-0 sm:px-0
                      lg:max-h-[60rem] lg:overflow-y-auto">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <caption className="sr-only">
            {`AFL Fantasy Classic prices, ${board.season}: ${shown.length} players.`}
          </caption>
          <thead className="lg:[&_th]:sticky lg:[&_th]:top-0 lg:[&_th]:z-[3] lg:[&_th]:bg-ground
            lg:[&_th:first-child]:z-[4]">
            <tr>
              <Head label="Player" sort="player" params={sorted}
                    className={`sticky left-0 z-[2] bg-ground pl-0 text-left sm:pl-0 xl:pl-0 ${PIN_EDGE}`} />
              <th scope="col" className={`${head} px-1 text-left max-sm:hidden xl:px-2`}>Pos</th>
              <Head label="Price" sort="price" params={sorted} />
              {moved ? <Head label="Last change" sort="last" params={sorted} /> : null}
              {pricedAt ? (
                <Head label="Priced at" sort="pricedat" params={sorted} title="The average his price stands for" />
              ) : null}
              {averages ? (
                <Head label="Proj avg" sort="avg" params={sorted}
                      title="Our projected average for the rest of the season" />
              ) : null}
              {values ? (
                <Head label="Value" sort="value" params={sorted} title="Projected average minus priced at" />
              ) : null}
              {games ? (
                <Head label="Games" sort="games" params={sorted} title="Games we expect him to play from here" />
              ) : null}
              {breakevens ? (
                <Head label="Breakeven" sort="be" params={sorted} title="The next score that keeps his price" />
              ) : null}
              {owners ? (
                <Head label="Owned" sort="owned" params={sorted} title="The share of AFL Fantasy teams that have him" />
              ) : null}
              {ahead.map(({ round, i }) => (
                <Head key={round} sort={AHEAD_SORTS[i]} params={sorted}
                      label={`Price after\u00a0R${round}${sorted.sort === AHEAD_SORTS[i] ? ", by\u00a0change" : ""}`}
                      title={`Our projected price after Round ${round}, sorted by the change`} />
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((p) => {
              const club = team(p.team);
              return (
                <tr key={p.player_id} data-player={p.player_id}>
                  <th scope="row"
                      className={`${ruled} sticky left-0 z-[1] bg-ground py-1 pr-2 text-left font-semibold
                        ${PIN_EDGE}`}>
                    {/* Phones, as Player trends: the chip and position chips under the name (Pos is a column from
                        640px), so price, priced at, average and value fit beside the pinned name. */}
                    <span className="grid w-[7.25rem] grid-cols-[auto_1fr] items-center gap-x-1.5 gap-y-1
                      sm:flex sm:w-auto sm:gap-2">
                      <span className="col-span-2 min-w-0 leading-[1.125rem] sm:order-2 sm:whitespace-nowrap">
                        <span className="sr-only">{`${club.name}: `}</span>
                        <Link href={rankingsPlayerHref(board.season, board.round, p.player_id)}
                              className="hover:underline">
                          <PlayerName name={p.name} />
                        </Link>
                      </span>
                      <span className="flex sm:order-1"><ClubChip club={club} /></span>
                      <span className="flex sm:hidden"><FantasyPositionTags positions={p.positions} /></span>
                    </span>
                  </th>
                  <td className={`${ruled} px-1 max-sm:hidden xl:px-2`}><FantasyPositionTags positions={p.positions} /></td>
                  <td className={`${num} font-semibold`}>{money(p.price)}</td>
                  {moved ? (
                    <td className={num}>
                      {p.last_change === null ? "–" : <ChangeValue text={moneyChange(p.last_change)} />}
                    </td>
                  ) : null}
                  {pricedAt ? <td className={num}>{one(p.priced_at)}</td> : null}
                  {averages ? <td className={num}>{one(p.avg)}</td> : null}
                  {values ? <td className={`${num} font-semibold`}>{signed(p.value)}</td> : null}
                  {games ? <td className={num}>{one(p.games)}</td> : null}
                  {breakevens ? <td className={num}>{p.breakeven === null ? "–" : Math.round(p.breakeven)}</td> : null}
                  {owners ? <td className={num}>{p.owned == null ? "–" : owned(p.owned)}</td> : null}
                  {ahead.map(({ round, i }) => <AheadCell key={round} ahead={p.ahead[i]} sorted={sorted.sort === AHEAD_SORTS[i]} />)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </TopScrollbar>
      {players.length > shown.length ? (
        <Link href={classicHref(params, { limit: params.limit + CLASSIC_PAGE })} scroll={false}
              className={`${linkClass} self-start`}>
          Show {Math.min(CLASSIC_PAGE, players.length - shown.length)} more ({players.length - shown.length} not shown)
        </Link>
      ) : null}
    </>
  );
}
