import type { Metadata } from "next";

import { DraftRoom } from "@/components/mock/draft-room";
import { Notice } from "@/components/notice";
import type { FantasyBoard } from "@/lib/api";
import { latestBoard } from "@/lib/mock/board";

export const metadata: Metadata = { title: "Draft room", robots: { index: false } };
// Built per request from the latest board (kept by the CDN: CACHED_PAGES), never at build time.
export const dynamic = "force-dynamic";

export default async function DraftRoomPage() {
  let board: FantasyBoard | null = null;
  try {
    board = await latestBoard();
  } catch {
    // Said below.
  }
  if (board) return <DraftRoom board={board} />;
  return (
    <main className="p-6">
      <Notice title="The draft room can't open right now">
        The player projections aren&apos;t available. Your draft is still saved in this browser: try again in a few minutes.
      </Notice>
    </main>
  );
}
