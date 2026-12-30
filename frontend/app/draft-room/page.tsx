import type { Metadata } from "next";

import { DraftRoom } from "@/components/mock/draft-room";
import { Notice } from "@/components/notice";
import { type FantasyBoard, getByes } from "@/lib/api";
import { type Byes, byesAfter } from "@/lib/byes";
import { latestBoard } from "@/lib/mock/board";

export const metadata: Metadata = { title: "Draft room", robots: { index: false } };
// Built per request from the latest board (kept by the CDN: CACHED_PAGES), never at build time.
export const dynamic = "force-dynamic";

export default async function DraftRoomPage() {
  let board: FantasyBoard | null = null;
  let byes: Byes = {};
  try {
    board = await latestBoard();
  } catch {
    // Said below.
  }
  if (board) {
    try {
      byes = byesAfter((await getByes({ season: board.season })).clubs, board.round);
    } catch {
      // Only an extra: the room opens without byes.
    }
  }
  if (board) return <DraftRoom board={board} byes={byes} />;
  return (
    <main className="p-6">
      <Notice title="The draft room can't open right now">
        The player projections aren&apos;t available. Your draft is still saved in this browser: try again in a few minutes.
      </Notice>
    </main>
  );
}
