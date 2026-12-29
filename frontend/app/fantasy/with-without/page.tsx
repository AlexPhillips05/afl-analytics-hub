import type { Metadata } from "next";

import { linkClass } from "@/components/fantasy-board";
import { ClubChip } from "@/components/fantasy-round-games";
import Link from "@/components/link";
import { Notice } from "@/components/notice";
import { WithWithoutControls, WithWithoutViews } from "@/components/with-without-controls";
import { WithWithoutTable } from "@/components/with-without-table";
import { ApiError, getWithWithout, getWithWithoutPlayers, type WithWithoutBoard, type WithWithoutPlayers } from "@/lib/api";
import { team } from "@/lib/teams";
import {
  clubNames, departure, findPlayers, FOUND_MAX, parseWithWithoutParams, WITH_WITHOUT_PATH, withWithoutHref,
  type WithWithoutParams, years,
} from "@/lib/with-without";

export const metadata: Metadata = {
  title: "With / without",
  description: "How AFL Fantasy players score when a teammate is out: points, centre bounces, kick-ins and ruck contests with and without him.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-4 px-4 pt-4 pb-16 sm:px-8 sm:pt-7 lg:px-12">
      {children}
    </main>
  );
}

/** Why there is nothing to compare, and what to try. `missed` is null when he played none of the games looked at. */
function Nothing({ board, span }: { board: WithWithoutBoard; span: string }) {
  const { player, missed, back } = board;
  const title = missed === null ? `${player.name} didn’t play a full game in ${span}`
    : board.view === "benefits" && missed < 2 ? `${player.name} has hardly missed a game` : "Not enough games to compare";
  return (
    <Notice title={title}>
      {`A comparison needs at least 3 games together and 2 apart. Try ${back === "all" ? "" : "a longer look back or "}another player.`}
    </Notice>
  );
}

const games = (n: number) => `${n} ${n === 1 ? "game" : "games"}`;

function Comparison({ board, params }: { board: WithWithoutBoard; params: WithWithoutParams }) {
  const { player, rows, missed } = board;
  const club = team(player.team);
  const gone = departure(player);
  const benefits = board.view === "benefits";
  const span = years(board.first_season, board.season);
  return (
    <section className="mt-2 flex flex-col gap-3" aria-labelledby="with-without-heading">
      <div className="flex flex-col gap-1.5">
        <h2 id="with-without-heading" className="flex items-start gap-2">
          <ClubChip club={club} colour={club.colour} />
          <span className="cond text-xl leading-5">
            {benefits ? `Who benefits when ${player.name} is out` : `${player.name} without each teammate`}
          </span>
          {gone ? <span className="shrink-0 text-xs leading-5 text-muted">{gone}</span> : null}
        </h2>
        {rows.length ? (
          <p className="max-w-[72ch] text-sm leading-6 text-muted">
            {benefits && missed !== null
              ? `He missed ${games(missed)}${player.left ? `, counting those since he ${player.now ? `moved to ${team(player.now).name}` : "left the club"}` : ""}. ` : null}
            <strong className="font-semibold text-ink">Likely to last</strong>{" "}
            is the part of Diff that is usually down to the absence.
          </p>
        ) : null}
      </div>
      {rows.length ? <WithWithoutTable key={`${board.view}-${player.player_id}-${board.back}`} board={board} params={params} />
        : <Nothing board={board} span={span} />}
      {rows.length ? (
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          {rows.some((r) => r.left) ? "“Now” and a club code: he has moved there. Former: no longer on any club’s list. " : null}
          {`Home-and-away games for ${club.name}, ${span}. A game with under half the time on the ground counts as missed. `
            + "A change in centre bounces or kick-ins tells you more than a change in points"
            + (board.back === "1" ? ". " : ", and this season alone is the better look back for those once he has missed a few games. ")
            + "Our next-game projections already allow for missing ruckmen and midfielders."}
        </p>
      ) : null}
    </section>
  );
}

export default async function WithWithoutPage({ searchParams }: { searchParams: SearchParams }) {
  const params = parseWithWithoutParams(await searchParams);
  let listing: WithWithoutPlayers;
  let board: WithWithoutBoard | null | undefined;   // undefined: nobody chosen yet; null: no such player
  try {
    [listing, board] = await Promise.all([
      getWithWithoutPlayers(),
      params.player === undefined ? undefined
        : getWithWithout({ view: params.view, player: params.player, back: params.back }).catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 404) return null;   // no such player
          throw error;
        }),
    ]);
  } catch {
    return (
      <Page>
        <Notice title="With / without is unavailable right now">
          The stats service isn&apos;t responding. Try again in a few minutes.
        </Notice>
      </Page>
    );
  }
  if (board === null) {
    return (
      <Page>
        <Notice title="No games for that player">
          With / without covers everyone who has played this season or last.{" "}
          <Link href={WITH_WITHOUT_PATH} className={linkClass}>Start again</Link>.
        </Notice>
      </Page>
    );
  }
  const clubs = clubNames(listing.players);
  const club = board ? board.player.team : clubs.find((c) => c === params.club);
  const found = params.q ? findPlayers(listing, params.q) : null;
  return (
    <Page>
      <div className="flex flex-col gap-2">
        <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">With / without</h1>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          What has happened when a teammate was out, not a projection.{" "}
          <Link href="/about/fantasy#with-without" className={`${linkClass} whitespace-nowrap`}>How it works</Link>
        </p>
      </div>
      <WithWithoutViews params={params} />
      <WithWithoutControls
        params={params} chosen={board?.player} season={listing.season}
        clubs={clubs} club={club}
        mates={listing.players.filter((p) => p.team === club).map(({ player_id, name, left, now }) => ({ player_id, name, left, now }))}
      />
      {found ? (
        <section aria-label="Search results" className="flex flex-col gap-1 text-sm">
          <p role="status" className="text-xs font-semibold text-muted">
            {found.length === 0 ? `No player matching “${params.q}”`
              : found.length > FOUND_MAX ? `Choose a player (${FOUND_MAX} of ${found.length}, highest average first)` : "Choose a player"}
          </p>
          <ul className="flex flex-col sm:flex-row sm:flex-wrap sm:gap-x-5">
            {found.slice(0, FOUND_MAX).map((p) => (
              <li key={p.player_id} className="flex min-h-10 items-center">
                <Link href={withWithoutHref(params, { player: p.player_id, q: undefined })} className={linkClass}>
                  {`${p.name} (${team(p.team).code})`}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {board ? <Comparison board={board} params={params} /> : found ? null : (
        <Notice title={params.view ? "Choose a player" : "Choose a missing player"}>
          {`${club ? "Pick a player" : "Pick a club and a player"} above, or search by name, to see how `
            + (params.view ? "he has scored without each teammate." : "his teammates have scored without him.")}
        </Notice>
      )}
    </Page>
  );
}
