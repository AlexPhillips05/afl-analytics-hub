// app/fantasy/trends/page.tsx
import type { Metadata } from "next";
import Link from "@/components/link";

import { linkClass } from "@/components/fantasy-board";
import { Notice } from "@/components/notice";
import { TrendsControls } from "@/components/trends-controls";
import { TrendsTable } from "@/components/trends-table";
import { ApiError, getTrendSeasons, getTrends, type TrendBoard, type TrendSeason } from "@/lib/api";
import { roundLabel } from "@/lib/fantasy";
import { parseTrendsParams } from "@/lib/trends";

export const metadata: Metadata = {
  title: "Player trends",
  description: "Who is rising and falling in AFL Fantasy: recent form, role changes and stats against the season.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-4 px-4 pt-4 pb-16 sm:px-8 sm:pt-7 lg:px-12">
      {children}
    </main>
  );
}

// One sentence: the table's caption says what the list is ranked by, and /about/fantasy#trends has the evidence.
// (Kept short so the first movers are on a phone's first screen.)
const HOW_TO = "Each player's last few games against his season average, and what is driving the change.";

export default async function TrendsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = parseTrendsParams(await searchParams);
  let seasons: TrendSeason[];
  let board: TrendBoard | null = null;
  try {
    seasons = await getTrendSeasons();
    const season = params.season ?? seasons[0]?.season;
    if (season !== undefined) {
      board = await getTrends({
        season, round: params.round, window: params.window, view: params.view, measure: params.measure,
        direction: params.direction, position: params.position === "ALL" ? undefined : params.position,
        q: params.q, limit: params.limit,
      }).catch((error) => {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      });
    }
  } catch {
    return (
      <Page>
        <Notice title="Player trends are unavailable right now">
          The projection service isn&apos;t responding. Try again in a few minutes.
        </Notice>
      </Page>
    );
  }
  if (seasons.length === 0 || board === null) {
    return (
      <Page>
        <Notice title="No player trends for that season or round">
          Trends appear once a season&apos;s players have enough games.{" "}
          <Link href="/fantasy/trends" className={linkClass}>Go to the latest trends</Link>.
        </Notice>
      </Page>
    );
  }
  const status = board.source === "backtest" ? "Backtest"
    : board.round === -1 ? `How they finished ${board.season - 1}` : `After ${roundLabel(board.round)}`;
  return (
    <Page>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Player trends · {board.season}</h1>
          <span className="cond px-1.5 py-0.5 text-xs tracking-wider ring-[1.5px] ring-ink ring-inset">{status}</span>
        </div>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          {HOW_TO}{" "}
          <Link href="/about/fantasy#trends" className={`${linkClass} whitespace-nowrap`}>How trends work</Link>
        </p>
      </div>
      <TrendsControls params={params} seasons={seasons} season={board.season} round={board.round} />
      <TrendsTable board={board} params={params} />
    </Page>
  );
}
