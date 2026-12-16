import type { ReactNode } from "react";

import { FantasyGamesTable, FantasyHistoryChart } from "@/components/fantasy-history-chart";
import { FantasyPanelShell } from "@/components/fantasy-panel-shell";
import { FantasyRoundStrip } from "@/components/fantasy-round-strip";
import { FantasyWorking } from "@/components/fantasy-working";
import type { FantasyEstimate, FantasyPlayerDetail, FantasyPlayerRow, Source } from "@/lib/api";
import { fantasyHref, injuryText, roundLabel, stripCells, type FantasyParams } from "@/lib/fantasy";
import { team as clubFor } from "@/lib/teams";

export const panelId = (playerId: string) => `fantasy-player-${playerId}`;

/** The open player's details as fetched: the details, "missing" (no projection for him, a 404) or "error". */
export type PanelDetail = FantasyPlayerDetail | "missing" | "error";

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
  row: Pick<FantasyPlayerRow, "player_id" | "name" | "team">; detail: PanelDetail;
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
      {/* On the injury list in force: the entry as printed, under his name. */}
      {typeof detail === "object" && detail.injury ? (
        <p data-injury-line="" className="-mt-2 text-sm leading-6 text-muted">{injuryText(detail.injury)}</p>
      ) : null}
      {detail === "missing" ? (
        <p className="text-sm leading-6 text-muted">No projection for this player in {season}.</p>
      ) : detail === "error" ? (
        <p className="text-sm leading-6 text-muted">
          This player&apos;s details aren&apos;t available right now. Try again in a few minutes.
        </p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-8">
          <Block title={game?.title ?? (backtest && detail.next_game?.round != null
            ? `Next game: ${roundLabel(detail.next_game.round)}` : "Next game")}>
            <FantasyWorking estimate={game?.estimate ?? detail.next_game} backtest={backtest} />
          </Block>
          <Block title={backtest ? `After ${roundLabel(round)}, as it happened` : "Rest of season"}>
            <FantasyRoundStrip cells={stripCells(detail, round, detail.injury, source)} backtest={backtest} />
          </Block>
          {/* This season only: before his first game the chart runs over the season's rounds ahead with the
              pre-season projection and no scores yet. */}
          <Block title={backtest ? "The season" : "Season so far"}>
            <FantasyHistoryChart history={detail.history} games={detail.games} rounds={detail.rounds}
                                 afterRound={backtest ? round : null} />
            <FantasyGamesTable games={detail.games} />
          </Block>
        </div>
      )}
    </FantasyPanelShell>
  );
}
