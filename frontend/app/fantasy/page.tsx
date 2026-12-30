import type { Metadata } from "next";
import Link from "@/components/link";

import {
  FantasyBoardTable, FantasyHeader, FantasyKey, linkClass, ROUND_GAMES_HOW_TO, ROUND_HOW_TO,
} from "@/components/fantasy-board";
import { DraftBoard } from "@/components/draft/draft-board";
import { FantasyRoundGames } from "@/components/fantasy-round-games";
import { FantasyRoundList } from "@/components/fantasy-round-list";
import { OnABye } from "@/components/on-a-bye";
import { FantasyRoundPeriod, FantasySettings } from "@/components/fantasy-settings";
import { Notice } from "@/components/notice";
import { type PanelDetail } from "@/components/fantasy-player-panel";
import {
  ApiError, type ByeBoard, type FantasyBoard, type FantasyRound, type FantasySeason, getByes, getFantasyBoard, getFantasyPlayer,
  getFantasyRound, getFantasySeasons, getRounds, type RoundInfo,
} from "@/lib/api";
import { byesAfter } from "@/lib/byes";
import {
  boardQuery, type FantasyParams, fantasyHref, gameRoundCandidates, parseFantasyParams, projectionBefore, roundLabel,
} from "@/lib/fantasy";

export const metadata: Metadata = {
  title: "Fantasy projections",
  description: "AFL Fantasy season projections for every listed player, with ranges, tiers and value over replacement.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-4 px-4 pt-4 pb-16 sm:px-8 sm:pt-7 lg:px-12">
      {children}
    </main>
  );
}

/** A player's panel details: "missing" when there is no projection for him (404), "error" when they don't load. */
async function playerDetail(season: number, playerId: string, round: number): Promise<PanelDetail> {
  try {
    return await getFantasyPlayer({ season, playerId, round });
  } catch (error) {
    return error instanceof ApiError && error.status === 404 ? "missing" : "error";
  }
}

/** The name of a player on the season's whole board (any position), or null. */
async function hiddenPlayerName(board: FantasyBoard, params: FantasyParams, playerId: string): Promise<string | null> {
  try {
    const whole = await getFantasyBoard({
      season: board.season, round: board.round, ...boardQuery({ ...params, position: "ALL" }),
    });
    return whole.players.find((p) => p.player_id === playerId)?.name ?? null;
  } catch {
    return null;
  }
}

type RoundView = { rounds: RoundInfo[]; game: number; data: FantasyRound };

/**
 * This round view's rounds (the season's fixtured rounds) and the chosen one's games: the round in the URL, else the
 * next round with estimates after the board's projection round, else the latest that has any.
 */
async function roundView(season: FantasySeason, boardRound: number, game: number | undefined): Promise<RoundView> {
  const rounds = await getRounds({ season: season.season, source: season.source });
  const numbers = rounds.map((r) => r.round_number);
  if (game !== undefined && numbers.includes(game)) {
    return { rounds, game, data: await getFantasyRound({ season: season.season, round: game }) };
  }
  // Usually the first candidate has estimates; the rest are tried in turn only when it has none.
  const candidates = gameRoundCandidates(numbers, boardRound);
  for (const round of candidates) {
    const data = await getFantasyRound({ season: season.season, round });
    if (data.games.length > 0) return { rounds, game: round, data };
  }
  const fallback = candidates[0] ?? boardRound + 1;
  return { rounds, game: fallback, data: { season: season.season, round: fallback, fixtures: [], games: [] } };
}

export default async function FantasyPage({ searchParams }: { searchParams: SearchParams }) {
  const params = parseFantasyParams(await searchParams);

  const drafting = params.draft && params.view === "rankings";

  let seasons: FantasySeason[];
  let board: FantasyBoard | null = null;
  let detail: PanelDetail | undefined;
  let round: RoundView | null = null;
  let info: FantasySeason | undefined;
  let byes: ByeBoard | null = null;
  try {
    seasons = await getFantasySeasons();
    // The API lists seasons newest first.
    info = seasons.find((s) => s.season === (params.season ?? seasons[0]?.season));
    if (info !== undefined) {
      const season = info.season;
      // The open player's details and (This round) the round's games load beside the board; the board's round is
      // the one in the URL, else the latest stored.
      const player = params.player;
      const boardRound = params.round ?? Math.max(...info.rounds);
      [board, detail, round, byes] = await Promise.all([
        getFantasyBoard({ season, round: params.round, ...boardQuery(drafting ? { ...params, position: "ALL" } : params) }).catch((error) => {
          if (error instanceof ApiError && error.status === 404) return null;
          throw error;
        }),
        player === undefined ? undefined : playerDetail(season, player, boardRound),
        params.view === "round" ? roundView(info, boardRound, params.game) : null,
        // Only an extra: the page stands without it.
        params.view === "round" || params.byes ? getByes({ season }).catch(() => null) : null,
      ]);
    }
  } catch {
    return (
      <Page>
        <Notice title="Fantasy projections are unavailable right now">
          The projection service isn&apos;t responding. Try again in a few minutes.
        </Notice>
      </Page>
    );
  }

  if (seasons.length === 0) {
    return (
      <Page>
        <Notice title="No fantasy projections yet">
          Each season is projected once its players are listed.{" "}
          <Link href="/about/fantasy" className={linkClass}>How the projections work</Link>.
        </Notice>
      </Page>
    );
  }
  if (board === null) {
    return (
      <Page>
        <Notice title="No projection for that season or round">
          There&apos;s no fantasy projection for that season or round.{" "}
          <Link href="/fantasy" className={linkClass}>Go to the latest projection</Link>.
        </Notice>
      </Page>
    );
  }

  const header = (
    <>
      <FantasyHeader season={board.season} round={board.round} source={board.source} seasons={seasons}
                     params={params} />
      <FantasySettings params={params} />
    </>
  );

  // An open player filtered out by position: say so (by name, from the whole board) with a way back to him.
  const hidden = params.view === "rankings" && !drafting && params.player && params.position !== "ALL"
    && !board.players.some((p) => p.player_id === params.player)
    ? await hiddenPlayerName(board, params, params.player) : null;

  if (params.view === "round" && round !== null) {
    const name = round.rounds.find((r) => r.round_number === round.game)?.round_name ?? roundLabel(round.game);
    const viewParams = { ...params, game: round.game };
    const roundProps = {
      params: viewParams, season: board.season, source: board.source, detail,
      panelRound: projectionBefore(info?.rounds ?? [board.round], round.game),
      injuries: new Map(board.players.flatMap((p) => (p.injury ? [[p.player_id, p.injury] as const] : []))),
      positions: new Map(board.players.map((p) => [p.player_id, p.positions])),
    };
    return (
      <Page>
        <FantasyHeader season={board.season} round={board.round} source={board.source} seasons={seasons}
                       params={viewParams}
                       subline={params.layout === "games" ? ROUND_GAMES_HOW_TO : ROUND_HOW_TO}
                       period={<FantasyRoundPeriod params={viewParams} seasons={seasons} season={board.season}
                                                   game={round.game} rounds={round.rounds} />} />
        <FantasySettings params={viewParams} />
        <OnABye round={round.game} clubs={byes?.rounds.find((r) => r.round === round.game)?.clubs ?? []}
                players={board.players} position={params.position} />
        {params.layout === "games" ? (
          <FantasyRoundGames data={round.data} roundName={name} {...roundProps} />
        ) : (
          <FantasyRoundList data={round.data} roundName={name} {...roundProps} />
        )}
      </Page>
    );
  }

  const clubByes = params.byes && byes ? byesAfter(byes.clubs, board.round) : undefined;
  return (
    <Page>
      {header}
      {board.players.length === 0 ? (
        params.position === "ALL" ? (
          <Notice title={`No projections for ${board.season}`}>
            No players have a season projection for this season yet.
          </Notice>
        ) : (
          <Notice title={`No ${params.position} players on the board`}>
            No listed players hold {params.position} status for this projection.{" "}
            <Link href={fantasyHref(params, { position: "ALL" })} className={linkClass}>Show every position</Link>.
          </Notice>
        )
      ) : (
        <>
          {hidden ? (
            <p className="text-sm text-muted">
              {hidden} isn&apos;t in this view ·{" "}
              <Link href={fantasyHref(params, { position: "ALL" })} scroll={false} className={linkClass}>
                Show all positions
              </Link>
            </p>
          ) : null}
          {params.byes && Object.keys(clubByes ?? {}).length === 0 ? (
            <p className="text-sm text-muted">
              {byes ? "No byes left this season." : "Byes aren't available right now. Try again in a few minutes."}
            </p>
          ) : null}
          {/* The key sits above the board, so its marks are explained before the rows are read. */}
          {drafting ? (
            <DraftBoard key={board.season} board={board} params={params} detail={detail} byes={clubByes} />
          ) : (
            <>
              <FantasyKey board={board} />
              <FantasyBoardTable board={board} params={params} detail={detail} byes={clubByes} />
            </>
          )}
        </>
      )}
    </Page>
  );
}
