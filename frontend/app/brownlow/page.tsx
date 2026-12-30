import type { Metadata } from "next";
import Link from "@/components/link";

import { RoundSelect } from "@/components/brownlow-round-picker";
import { BrownlowGames } from "@/components/brownlow-games";
import { BrownlowPreseason } from "@/components/brownlow-preseason";
import { CountSheet, washColour, WINNER_ROW } from "@/components/count-sheet";
import { MedalIcon } from "@/components/icons";
import { Notice } from "@/components/notice";
import { ScrollToHash } from "@/components/scroll-to-hash";
import { SeasonSelect } from "@/components/season-select";
import {
  ApiError,
  type BrownlowGames as GamesData,
  type BrownlowSeason,
  type BrownlowSheet,
  getBrownlowGames,
  getBrownlowSeasons,
  getBrownlowSheet,
} from "@/lib/api";
import { awaitingVotes, parseSheetLimit, parseSheetSort, SHEET_MAX, SHEET_PAGE, sheetHref, sheetSubline, statusLabel } from "@/lib/brownlow";
import { parseTipsQuery } from "@/lib/home";

export const metadata: Metadata = {
  title: "Brownlow predictor",
  description: "Projected Brownlow Medal votes, game by game, with each player's projected total and chances.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-6 px-4 pt-7 pb-16 sm:px-8 sm:pt-9 lg:px-12">
      {children}
    </main>
  );
}

const linkClass = "font-semibold text-ink underline";

export default async function BrownlowPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const query = parseTipsQuery(params);
  const gamesParam = Array.isArray(params.games) ? params.games[0] : params.games;
  const gamesRound = gamesParam !== undefined && /^\d+$/.test(gamesParam) ? Number(gamesParam) : undefined;

  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const sort = parseSheetSort(one(params.sort), one(params.dir));
  const limit = parseSheetLimit(one(params.limit));
  // The player of the sheet cell that linked to the games list: listed and highlighted in his game.
  const player = one(params.player) || undefined;

  let seasons: BrownlowSeason[];
  let sheet: BrownlowSheet | null = null;
  let games: GamesData | null = null;
  let missing = false;
  let preseason: number | null = null;
  try {
    seasons = await getBrownlowSeasons();
    // Off-season the page opens on the latest season with projections (the API lists them newest first).
    // (a fixtured season with no projection yet is listed first, with no rounds: reachable from the dropdown).
    const season = query.season ?? seasons.find((s) => s.rounds.length > 0)?.season ?? seasons[0]?.season;
    preseason = seasons.find((s) => s.season === season && s.rounds.length === 0)?.season ?? null;
    if (season !== undefined && preseason === null) {
      try {
        sheet = await getBrownlowSheet({ season, round: query.round, limit: SHEET_MAX });
        // The games list shows the round picked from a sheet cell, else the sheet's own round. A round with no
        // games list just leaves the list out.
        try {
          games = await getBrownlowGames({ season, round: gamesRound ?? sheet.round, player });
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 404)) throw error;
        }
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
        missing = true;
      }
    }
  } catch {
    return (
      <Page>
        <Notice title="The Brownlow count is unavailable right now">
          The projection service isn&apos;t responding. Try again in a few minutes.
        </Notice>
      </Page>
    );
  }

  if (seasons.length === 0) {
    return (
      <Page>
        <Notice title="No Brownlow projection yet">
          The count is projected once a season&apos;s first games have vote estimates.{" "}
          <Link href="/about/brownlow" className={linkClass}>How the count is projected</Link>.
        </Notice>
      </Page>
    );
  }
  if (preseason !== null) {
    return (
      <Page>
        <BrownlowPreseason
          season={preseason}
          previous={seasons.find((s) => s.rounds.length > 0)?.season}
          seasonSelect={<SeasonSelect seasons={seasons.map((s) => s.season)} season={preseason} path="/brownlow"
            backtest={seasons.filter((s) => s.source === "backtest").map((s) => s.season)} />}
        />
      </Page>
    );
  }
  if (missing || sheet === null) {
    return (
      <Page>
        <Notice title="No projection for that round">
          There&apos;s no Brownlow projection for that season or round.{" "}
          <Link href="/brownlow" className={linkClass}>Go to the latest count</Link>.
        </Notice>
      </Page>
    );
  }

  const status = statusLabel(sheet);
  const awaiting = awaitingVotes(sheet);
  const stored = seasons.find((s) => s.season === sheet.season)?.rounds ?? [sheet.round];
  return (
    <Page>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="flex min-w-0 grow basis-full flex-col gap-2 lg:basis-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Brownlow · {sheet.season}</h1>
            <span
              className={`cond px-1.5 py-0.5 text-xs tracking-wider ${
                status === "BACKTEST" ? "bg-ink text-ground" : "ring-[1.5px] ring-ink ring-inset"
              }`}
            >
              {status}
            </span>
            {sheet.counted ? (
              <span className="cond px-1.5 py-0.5 text-xs tracking-wider ring-[1.5px] ring-ink ring-inset">Counted</span>
            ) : null}
          </div>
          <p className="max-w-[70ch] text-sm leading-6 text-muted">
            {sheetSubline(sheet)}{" "}
            <Link href="/about/brownlow" className={linkClass}>How the count is projected</Link>
          </p>
          <p className="max-w-[70ch] text-sm leading-6 text-muted">
            Each row is a player&apos;s season, one box per game, showing the votes the model expects him to have
            polled. Pick a round to see the count as it stood after it. Select any box to see that game&apos;s likely
            3-2-1 in the{" "}
            <a href="#games" className={linkClass}>round&apos;s games below the sheet</a>.
          </p>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:items-end sm:gap-4">
          <SeasonSelect seasons={seasons.map((s) => s.season)} season={sheet.season} path="/brownlow"
            backtest={seasons.filter((s) => s.source === "backtest").map((s) => s.season)} />
          <div className="lg:hidden">
            <RoundSelect season={sheet.season} round={sheet.round} rounds={stored} sort={sort} limit={limit} />
          </div>
        </div>
      </div>
      {/* The key comes first, so the marks are explained before the sheet is read. */}
      <SheetKey counted={sheet.counted} awaiting={awaiting} />
      {/* Keyed by season and round so the vote cells fill in again when the round changes. */}
      <CountSheet key={`${sheet.season}-${sheet.round}`} sheet={sheet} projectedRounds={stored} sort={sort} games={gamesRound}
        player={player} limit={limit} />
      {sheet.players.length > limit ? (
        <Link
          href={sheetHref({ season: sheet.season, round: sheet.round, games: gamesRound, player, sort, limit: limit + SHEET_PAGE })}
          scroll={false} className={`${linkClass} self-start text-sm`}
        >
          Show {Math.min(SHEET_PAGE, sheet.players.length - limit)} more players
        </Link>
      ) : null}
      {awaiting ? (
        <p className="max-w-[70ch] text-sm leading-6 text-muted">
          Dotted boxes are games whose coaches votes aren&apos;t out yet. They usually arrive the Monday after the
          round, but the coaches hold back their votes for the last few rounds until their awards night in late August.
          Until then those games are projected from each player&apos;s form.
        </p>
      ) : null}
      {games ? <BrownlowGames data={games} asOf={sheet.round} picked={player} /> : null}
      <ScrollToHash />
    </Page>
  );
}

/** What the cells mean, in the cells' own marks; shown above the sheet. */
function SheetKey({ counted, awaiting }: { counted: boolean; awaiting: boolean }) {
  // Each swatch and its label wrap as one unit.
  const item = "flex items-center gap-2 whitespace-nowrap";
  const swatch = "inline-block h-4 w-[18px] shrink-0";
  const edge = "shadow-[inset_0_0_0_1px_var(--marker-edge-bar)]"; // as the vote cells: ink in light mode
  return (
    <ul aria-label="Key to the sheet" className="flex flex-wrap gap-x-6 gap-y-2 text-xs leading-4 text-muted">
      <li className={item}>
        <span aria-hidden="true" className={`${swatch} marker-edge bg-marker`} />
        2.5+ expected votes
      </li>
      <li className={item}>
        <span aria-hidden="true" className={`${swatch} ${edge} bg-marker/65`} />
        1.5–2.5
      </li>
      <li className={item}>
        <span aria-hidden="true" className={`${swatch} ${edge} bg-marker/35`} />
        0.5–1.5
      </li>
      <li className={item}>
        <span aria-hidden="true" className={`${swatch} ${edge} bg-marker/15`} />
        0.1–0.5
      </li>
      {counted ? (
        <li className={item}>
          <span aria-hidden="true" className="flex gap-0.5">
            <span className="size-1 bg-ink" /><span className="size-1 bg-ink" /><span className="size-1 bg-ink" />
          </span>
          Actual votes
        </li>
      ) : null}
      {counted ? (
        <li className={item}>
          <span className="font-semibold text-ink">Diff</span> Actual − expected total
        </li>
      ) : null}
      {counted ? (
        <li className={item}>
          <span aria-hidden="true" className={`flex h-5 w-7 shrink-0 items-center justify-center ${WINNER_ROW}`}>
            <MedalIcon className="size-4 text-ink" />
          </span>
          Medal winner
        </li>
      ) : null}
      <li className={item}>
        <span aria-hidden="true" className={`${swatch} ${edge} hatch-wash`} style={{ backgroundColor: washColour(2) }} />
        Projected per game left
      </li>
      {awaiting ? (
        <li className={item}>
          <span aria-hidden="true" className="h-4 w-[18px] shrink-0 border-[1.5px] border-dotted border-ink" />
          Coaches votes not out yet
        </li>
      ) : null}
      <li className={item}>
        <span aria-hidden="true" className="size-2 ring-[1.5px] ring-muted ring-inset" />
        Didn&apos;t play
      </li>
      <li className={item}>
        <span aria-hidden="true" className="w-2 text-center">B</span>
        Bye
      </li>
      <li className="flex basis-full items-center gap-2 sm:basis-auto">
        <span aria-hidden="true" className="flex h-4 w-28 shrink-0 items-center">
          <span className="relative block h-full w-full">
            <span className="absolute inset-x-0 top-[7px] h-0.5 bg-rule" />
            <span className="absolute top-[3px] left-[20%] h-2.5 w-[55%] ring-[1.5px] ring-ink ring-inset" />
            <span className="marker-edge absolute top-px left-[45%] h-3.5 w-1.5 bg-marker" />
          </span>
        </span>
        <span>Expected total in fluoro{counted ? ", actual as a tick" : ""}, 10–90% Outcome Range boxed</span>
      </li>
    </ul>
  );
}
