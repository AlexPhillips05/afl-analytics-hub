import type { ReactNode } from "react";

import { FantasyGamesTable, FantasyHistoryChart } from "@/components/fantasy-history-chart";
import { FantasyPanelShell } from "@/components/fantasy-panel-shell";
import { FantasyRoundStrip } from "@/components/fantasy-round-strip";
import { FantasyWorking } from "@/components/fantasy-working";
import type { FantasyEstimate, FantasyPlayerDetail, FantasyPlayerRow, Source } from "@/lib/api";
import { fantasyHref, roundLabel, stripCells, type FantasyParams } from "@/lib/fantasy";
import { team as clubFor } from "@/lib/teams";

export const panelId = (playerId: string) => `fantasy-player-${playerId}`;

/**
 * The open player's details as fetched: the details (with last season's, `previous`, when he has no games yet this
 * season and played last season), "missing" (no projection for him, a 404) or "error".
 */
export type PanelDetail = (FantasyPlayerDetail & { previous?: FantasyPlayerDetail }) | "missing" | "error";

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 border-t-[3px] border-rule-strong pt-2">
      <h3 className="cond text-lg leading-tight">{title}</h3>
      {children}
    </div>
  );
}

/**
 * One player opened in place under his board row: his next game as the working (from This round, that round's game:
 * `game` overrides the stored next game and titles the block), the rest of his season round by
 * round, and his season so far with how the projection moved. Side by side from 1024px, stacked below.
 */
export function FantasyPlayerPanel({ row, detail, params, season, round, source, game }: {
  row: Pick<FantasyPlayerRow, "player_id" | "name" | "team" | "af_status">; detail: PanelDetail;
  params: FantasyParams; season: number; round: number; source: Source;
  /** This round's view: the round's estimate for him (shown in place of his stored next game) and its title. */
  game?: { estimate: FantasyEstimate; title: string };
}) {
  const backtest = source === "backtest";
  const club = clubFor(row.team);
  const closeHref = fantasyHref(params, { player: undefined });
  return (
    <FantasyPanelShell id={panelId(row.player_id)} playerId={row.player_id} closeHref={closeHref}
                       label={`${row.name}, ${club.name}: next game, rest of season and season so far`}>
      <h2 className="pr-20 text-lg leading-6 font-semibold">
        {row.name} <span className="font-normal text-muted">· {club.name}</span>
      </h2>
      {detail === "missing" ? (
        <p className="text-sm leading-6 text-muted">No projection for this player in {season}.</p>
      ) : detail === "error" ? (
        <p className="text-sm leading-6 text-muted">
          This player&apos;s details aren&apos;t available right now. Try again in a few minutes.
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-8">
          <Block title={game?.title ?? "Next game"}>
            <FantasyWorking estimate={game?.estimate ?? detail.next_game} backtest={backtest} />
          </Block>
          <Block title={backtest ? `After ${roundLabel(round)}, as it happened` : "Rest of season"}>
            <FantasyRoundStrip cells={stripCells(detail, round, row.af_status, source)} backtest={backtest} />
          </Block>
          {detail.games.length === 0 && detail.previous && detail.previous.games.length > 0 ? (
            // Before his first game this season: last season's scores, as what happened (no projection line).
            <Block title={`${detail.previous.season} season`}>
              <p className="text-sm leading-6 text-muted">
                No games yet in {season}. His {detail.previous.season} scores, game by game:
              </p>
              <FantasyHistoryChart history={[]} games={detail.previous.games} rounds={[]} afterRound={null}
                                   season={detail.previous.season} />
              <FantasyGamesTable games={detail.previous.games} season={detail.previous.season} />
            </Block>
          ) : (
            <Block title={backtest ? "The season" : "Season so far"}>
              <FantasyHistoryChart history={detail.history} games={detail.games} rounds={detail.rounds}
                                   afterRound={backtest ? round : null} />
              <FantasyGamesTable games={detail.games} />
            </Block>
          )}
        </div>
      )}
    </FantasyPanelShell>
  );
}
