import type { Metadata } from "next";
import Link from "@/components/link";

import { linkClass } from "@/components/fantasy-board";
import { PreDraftList } from "@/components/list/pre-draft-list";
import { Notice } from "@/components/notice";
import { ApiError, type FantasyBoard, type FantasySeason, getByes, getFantasyBoard, getFantasySeasons } from "@/lib/api";
import { type Byes, byesAfter } from "@/lib/byes";
import { boardQuery, parseFantasyParams } from "@/lib/fantasy";

export const metadata: Metadata = {
  title: "Pre-draft list",
  description: "Put every AFL Fantasy player in your own draft order, with your own tiers, then draft from it.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-4 px-4 pt-4 pb-16 sm:px-8 sm:pt-7 lg:px-12">
      {children}
    </main>
  );
}

export default async function PreDraftListPage({ searchParams }: { searchParams: SearchParams }) {
  const params = parseFantasyParams(await searchParams);

  let seasons: FantasySeason[];
  let board: FantasyBoard | null = null;
  let byes: Byes = {};
  try {
    seasons = await getFantasySeasons();
    // The list is for the coming draft, so always the latest season (the API lists seasons newest first).
    const info = seasons[0];
    if (info !== undefined) {
      // The list always holds the whole pool; the position filter and search only narrow what is shown.
      const [found, clubs] = await Promise.all([
        getFantasyBoard({ season: info.season, ...boardQuery({ ...params, position: "ALL" }) }).catch((error) => {
          if (error instanceof ApiError && error.status === 404) return null;
          throw error;
        }),
        getByes({ season: info.season }).then((b) => b.clubs).catch(() => []),      // only an extra
      ]);
      board = found;
      if (found) byes = byesAfter(clubs, found.round);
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
        <Notice title="No projection for this season yet">
          The pre-draft list opens once this season&apos;s players have a projection.{" "}
          <Link href="/fantasy" className={linkClass}>Go to the rankings</Link>.
        </Notice>
      </Page>
    );
  }

  return (
    <Page>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="flex min-w-0 grow basis-full flex-col gap-2 lg:basis-0">
          <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Pre-draft list · {board.season}</h1>
          <p className="max-w-[72ch] text-sm leading-6 text-muted">
            Drag players into your order, or type a rank. Add tier breaks where you&apos;d change plans, and mark the players
            you&apos;re hot or cold on. Saved in this browser; use it in draft mode as &ldquo;My list&rdquo;.
          </p>
          {/* Touch screens have no hover, so say where the options are. */}
          <p className="hidden max-w-[72ch] text-sm leading-6 font-semibold pointer-coarse:block">
            Hold a player and drag to move them. Hold and let go to mark them hot or cold, or add a tier break.
          </p>
        </div>
      </div>
      {board.players.length === 0 ? (
        <Notice title={`No projections for ${board.season}`}>No players have a season projection for this season yet.</Notice>
      ) : (
        <PreDraftList key={board.season} board={board} params={params} byes={byes} />
      )}
    </Page>
  );
}
