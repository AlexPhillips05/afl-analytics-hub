import type { Metadata } from "next";
import Link from "next/link";

import { Notice } from "@/components/notice";
import { RatingsView } from "@/components/ratings-view";
import { SeasonSelect } from "@/components/season-select";
import { ApiError, getRatingHistory, getRatingSeasons } from "@/lib/api";
import { longDate } from "@/lib/format";
import { parseTipsQuery } from "@/lib/home";
import { ratingsStatus } from "@/lib/ratings";

export const metadata: Metadata = {
  title: "Ratings",
  description: "Every AFL club's rating through the season, round by round.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-6 px-4 pt-7 pb-16 sm:px-8 sm:pt-9 lg:px-12">
      {children}
    </main>
  );
}

export default async function RatingsPage({ searchParams }: { searchParams: SearchParams }) {
  const { season } = parseTipsQuery(await searchParams);

  let seasons, history;
  try {
    [seasons, history] = await Promise.all([getRatingSeasons(), getRatingHistory({ season })]);
  } catch (error) {
    const missing = error instanceof ApiError && error.status === 404;
    return (
      <Page>
        <Notice title={missing ? "No ratings for that season" : "Ratings are unavailable right now"}>
          {missing ? (
            <>
              There are no results for that season yet.{" "}
              <Link href="/ratings" className="font-semibold text-ink underline">
                Go to the latest ratings
              </Link>
              .
            </>
          ) : (
            "The ratings service isn't responding. Try again in a few minutes."
          )}
        </Notice>
      </Page>
    );
  }

  return (
    <Page>
      <RatingsView
        key={history.season}
        history={history}
        intro={
          <div key="intro" className="flex min-w-0 grow basis-full flex-col gap-2 lg:basis-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Ratings · {history.season}</h1>
              <span className="cond px-1.5 py-0.5 text-xs tracking-wider ring-[1.5px] ring-ink ring-inset">
                {ratingsStatus(history)}
              </span>
            </div>
            <p className="max-w-[70ch] text-sm leading-6 text-muted">
              {history.as_of === null
                ? "Each club's rating is carried over from last season and updates after each game."
                : `Each club's rating after every game, to ${longDate(history.as_of)}.`}{" "}
              {history.as_of === null ? null : (
                <>
                  Pick clubs from the list, or click a line, to compare them; hover over a line (tap on a phone) for
                  each round&apos;s game.{" "}
                </>
              )}
              <Link href="/about#ratings" className="font-semibold whitespace-nowrap text-ink underline">
                How ratings work
              </Link>
            </p>
          </div>
        }
        seasonSelect={<SeasonSelect key="season" seasons={seasons} season={history.season} path="/ratings" />}
      />
    </Page>
  );
}
