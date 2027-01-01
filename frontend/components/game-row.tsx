import { GameTags } from "@/components/game-tags";
import { GameTime } from "@/components/game-time";
import { RowDisclosure } from "@/components/row-disclosure";
import { TeamFields } from "@/components/team-fields";
import { TipDetail, TipMarker } from "@/components/tip-marker";
import { WetMark } from "@/components/wet-tag";
import { WorkingPanel } from "@/components/working-panel";
import type { Game } from "@/lib/api";
import { team, venueName } from "@/lib/teams";

/** One game: when and where, the two clubs meeting at the seam, the tip and its outcome, and the working on demand. */
export function GameRow({ game, row = 0 }: { game: Game; row?: number }) {
  const home = team(game.home_team);
  const away = team(game.away_team);
  return (
    <article aria-label={`${home.name} v ${away.name}`} className="border-t">
      <RowDisclosure
        meta={
          <p className="flex flex-wrap gap-x-2 text-[0.8125rem] leading-5 lg:flex-col">
            <span className="font-semibold">
              <GameTime iso={game.start_time} confirmed={game.time_confirmed} />
            </span>
            {/* A wet game (5mm+ of rain at the ground on the day): the rain cloud beside the venue; the amount is in its
                title and screen-reader text. */}
            <span className="inline-flex items-center gap-1.5 text-muted">
              {venueName(game.venue) ?? "Venue TBC"}
              <WetMark weather={game.weather} />
            </span>
            <GameTags highlights={game.highlights} />
          </p>
        }
        fields={<TeamFields home={home} away={away} homeWinProb={game.home_win_prob} row={row} />}
        tip={
          <div className="flex min-w-0 items-center gap-3">
            <TipMarker game={game} />
            <TipDetail game={game} />
          </div>
        }
        panel={<WorkingPanel game={game} />}
      />
    </article>
  );
}
