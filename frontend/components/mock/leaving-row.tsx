import { ClubSwatch } from "@/components/club-swatch";
import { pickFill } from "@/components/mock/pick-board";
import { shortName } from "@/lib/fantasy";
import { teamName } from "@/lib/mock/csv";
import type { MockDraft } from "@/lib/mock/types";
import { team as clubFor } from "@/lib/teams";

/** What a drafted player's row becomes: his position's colour, him and who took him, held and then folded shut. */
export function LeavingRow({ draft, name, club, position, taker }: {
  draft: MockDraft; name: string; club: string;
  /** The position he plays first, as on the board. */
  position: string | undefined;
  /** The team that took him, 0-based. */
  taker: number;
}) {
  return (
    <div className={`row-leave flex items-center justify-between gap-3 overflow-hidden px-2 ${pickFill(position)}`}>
      <span className="flex min-w-0 items-center gap-2 text-sm font-semibold"><ClubSwatch club={clubFor(club)} small />{shortName(name, 16)}</span>
      <span className="cond shrink-0 text-base">{taker === draft.userTeam ? "Your pick" : teamName(taker, draft)}</span>
    </div>
  );
}
