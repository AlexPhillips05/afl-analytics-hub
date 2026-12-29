import type { Metadata } from "next";

import Link from "@/components/link";
import { MockSetupForm } from "@/components/mock/setup-form";
import { Notice } from "@/components/notice";
import type { FantasyBoard } from "@/lib/api";
import { latestBoard } from "@/lib/mock/board";

export const metadata: Metadata = {
  title: "Mock draft",
  description: "Practise your AFL Fantasy draft against computer teams that pick roughly as real people do.",
};
// Built per request from the latest board (kept by the CDN: CACHED_PAGES), never at build time.
export const dynamic = "force-dynamic";

export default async function MockDraftPage() {
  let board: FantasyBoard | null = null, down = false;
  try {
    board = await latestBoard();
  } catch {
    down = true;
  }
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-6 px-4 pt-4 pb-16 sm:px-8 sm:pt-7 lg:px-12">
      <div className="flex flex-col gap-2">
        <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Mock draft{board ? ` · ${board.season}` : ""}</h1>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          Practise your draft against computer teams that pick roughly as real people do. It opens in its own tab and is
          saved in this browser as you go.{" "}
          <Link href="/about/fantasy#mock-draft" className="font-semibold text-ink underline underline-offset-2">
            How the computer teams pick
          </Link>
        </p>
      </div>
      {board ? (
        <MockSetupForm season={board.season} rows={board.players.map(({ player_id, name, team, positions, rank, market_rank, adp }) =>
          ({ player_id, name, team, positions, rank, market_rank, adp }))} />
      ) : down ? (
        <Notice title="Fantasy projections are unavailable right now">
          The projection service isn&apos;t responding. Try again in a few minutes.
        </Notice>
      ) : (
        <Notice title="No projection for this season yet">Mock drafts open once this season&apos;s players have a projection.</Notice>
      )}
    </main>
  );
}
