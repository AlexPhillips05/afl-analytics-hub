import type { Metadata } from "next";

import { ByeClubsTable, ByeRoundsTable } from "@/components/byes-table";
import { linkClass } from "@/components/fantasy-board";
import Link from "@/components/link";
import { Notice } from "@/components/notice";
import { SeasonSelect } from "@/components/season-select";
import { ApiError, type ByeBoard, type FantasySeason, getByes, getFantasySeasons } from "@/lib/api";
import { BYES_PATH, listNames } from "@/lib/byes";
import { roundLabel } from "@/lib/fantasy";
import { team } from "@/lib/teams";

export const metadata: Metadata = {
  title: "Bye planner",
  description: "Every AFL club's bye round, and how many of the top AFL Fantasy players miss each one.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-4 px-4 pt-4 pb-16 sm:px-8 sm:pt-7 lg:px-12">
      {children}
    </main>
  );
}

export default async function ByesPage({ searchParams }: { searchParams: SearchParams }) {
  const { season: raw } = await searchParams;
  const asked = typeof raw === "string" && /^\d{4}$/.test(raw) ? Number(raw) : undefined;
  let seasons: FantasySeason[];
  let board: ByeBoard | null;
  try {
    [seasons, board] = await Promise.all([
      getFantasySeasons(),
      getByes({ season: asked }).catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }),
    ]);
  } catch {
    return (
      <Page>
        <Notice title="The bye planner is unavailable right now">
          The stats service isn&apos;t responding. Try again in a few minutes.
        </Notice>
      </Page>
    );
  }
  if (board === null) {
    return (
      <Page>
        <Notice title="No byes for that season">
          The bye planner covers 2022 onward.{" "}
          <Link href={BYES_PATH} className={linkClass}>Go to the latest season</Link>.
        </Notice>
      </Page>
    );
  }
  const { season, top } = board;
  const basis = board.round === -1 ? "our pre-season projection" : `our projection after ${roundLabel(board.round)}`;
  return (
    <Page>
      <div className="flex flex-col gap-2">
        <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Bye planner · {season}</h1>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          The clubs off in each round, and how many of the top {top} AFL Fantasy players (by average in {basis}) go with
          them. Choose a round to see who.{" "}
          <Link href="/about/fantasy#bye-planner" className={`${linkClass} whitespace-nowrap`}>How it works</Link>
        </p>
      </div>
      <SeasonSelect seasons={seasons.map((s) => s.season)} season={season} path={BYES_PATH} />
      {board.rounds.length ? (
        <div className="mt-2 grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-14">
          <section aria-labelledby="by-round" className="flex min-w-0 flex-col gap-3">
            <h2 id="by-round" className="cond text-xl leading-none">By round</h2>
            <ByeRoundsTable board={board} />
            <div className="flex max-w-[72ch] flex-col gap-1 text-xs leading-5 text-muted">
              <p>Bold is the most in that column. A player with two positions counts in both.</p>
              {board.opening_round.length ? (
                <p>
                  Only {board.opening_round.length} clubs played in the Opening Round. Missing it isn&apos;t counted as a
                  bye: the early byes even it up.
                </p>
              ) : null}
              {board.doubles.map((d) => (
                <p key={d.round}>
                  {`${listNames(d.clubs.map((c) => team(c).name))} played twice in ${roundLabel(d.round)}, which included a postponed game.`}
                </p>
              ))}
            </div>
          </section>
          <section aria-labelledby="by-club" className="flex min-w-0 flex-col gap-3">
            <h2 id="by-club" className="cond text-xl leading-none">By club</h2>
            <ByeClubsTable clubs={board.clubs} season={season} />
          </section>
        </div>
      ) : (
        <Notice title={`No byes in the ${season} fixture yet`}>They appear here once the fixture has them.</Notice>
      )}
    </Page>
  );
}
