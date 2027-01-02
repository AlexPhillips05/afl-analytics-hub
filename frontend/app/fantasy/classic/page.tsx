import { createHash } from "node:crypto";

import type { Metadata } from "next";

import { ClassicSwitch } from "@/components/classic/classic-switch";
import { SquadPage } from "@/components/classic/squad-page";
import { Notice } from "@/components/notice";
import { ApiError, type ClassicSquadBoard, getClassicSquad } from "@/lib/api";
import { firstSquad } from "@/lib/classic-squad/first";

export const metadata: Metadata = {
  title: "Classic squad",
  description: "The best 30 players we can find under the AFL Fantasy Classic salary cap, or your own squad with "
    + "our projections.",
};
// Built per request from the latest prices (kept by the CDN: CACHED_PAGES), never at build time.
export const dynamic = "force-dynamic";

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-3 px-4 pt-4 pb-16 sm:px-8 lg:px-12">
      {children}
    </main>
  );
}

/** The same for the same figures, whatever order the players come in. A page left open that is sent new ones starts
 * again from what is saved, so no squad is shown at another day's prices; sent the same, it keeps its Undo. */
function boardKey(board: ClassicSquadBoard): string {
  const players = [...board.players].sort((a, b) => (a.player_id < b.player_id ? -1 : 1));
  return createHash("sha256").update(JSON.stringify({ ...board, players })).digest("hex");
}

export default async function ClassicSquadPage() {
  let board: ClassicSquadBoard;
  try {
    board = await getClassicSquad();
  } catch (error) {
    const none = error instanceof ApiError && error.status === 404;
    return (
      <Page>
        <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Classic squad</h1>
        <ClassicSwitch on="squad" />
        <Notice title={none ? "No Classic prices yet" : "The squad is unavailable right now"}>
          {none ? "A squad appears here once AFL Fantasy opens the season."
            : "The stats service isn't responding. Try again in a few minutes."}
        </Notice>
      </Page>
    );
  }
  // Nothing to pick from or for: a squad saved in the browser is left as it is.
  if (board.rounds.length === 0 || board.players.length === 0) {
    const over = board.players.length > 0;
    return (
      <Page>
        <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Classic squad</h1>
        <ClassicSwitch on="squad" />
        <Notice title={over ? "The season is over" : "No Classic prices yet"}>
          {over ? "There are no rounds left to pick a squad for."
            : "A squad appears here once AFL Fantasy prices the players."}
        </Notice>
      </Page>
    );
  }
  return <Page><SquadPage key={boardKey(board)} board={board} first={await firstSquad(board)} /></Page>;
}
