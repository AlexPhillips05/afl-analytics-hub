import type { Metadata } from "next";
import Link from "next/link";

import { LadderTable } from "@/components/ladder-table";
import { LocalDate } from "@/components/local-date";
import { Notice } from "@/components/notice";
import { ScaleSwitch } from "@/components/scale-switch";
import { SeasonSelect } from "@/components/season-select";
import { ApiError, getLadder, getLadderSeasons } from "@/lib/api";
import { parseTipsQuery } from "@/lib/home";
import { statusLabel } from "@/lib/ladder";

export const metadata: Metadata = {
  title: "Ladder",
  description: "The AFL ladder and where the model projects each club to finish.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-6 px-4 pt-7 pb-16 sm:px-8 sm:pt-9 lg:px-12">
      {children}
    </main>
  );
}

export default async function LadderPage({ searchParams }: { searchParams: SearchParams }) {
  const { season } = parseTipsQuery(await searchParams);

  let seasons, ladder;
  try {
    [seasons, ladder] = await Promise.all([getLadderSeasons(), getLadder({ season })]);
  } catch (error) {
    const missing = error instanceof ApiError && error.status === 404;
    return (
      <Page>
        <Notice title={missing ? "No ladder for that season" : "The ladder is unavailable right now"}>
          {missing ? (
            <>
              There are no results or fixtures for that season.{" "}
              <Link href="/ladder" className="font-semibold text-ink underline">
                Go to this season&apos;s ladder
              </Link>
              .
            </>
          ) : (
            "The ladder service isn't responding. Try again in a few minutes."
          )}
        </Notice>
      </Page>
    );
  }

  const run = ladder.projection_run;
  return (
    <Page>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="flex min-w-0 grow basis-full flex-col gap-2 lg:basis-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Ladder · {ladder.season}</h1>
            <span className="cond px-1.5 py-0.5 text-xs tracking-wider ring-[1.5px] ring-ink ring-inset">
              {statusLabel(ladder)}
            </span>
          </div>
          <p className="max-w-[70ch] text-sm leading-6 text-muted">
            {run ? (
              <>
                Projected from {run.simulations.toLocaleString("en-AU")}{" "}
                simulations of the remaining games, using
                each game&apos;s tip. Updated <LocalDate iso={run.generated_at} />.{" "}
                {ladder.status === "pre-season" ? "No games played yet, so clubs are in projected order. " : null}
                {ladder.status !== "final" ? "Chances allow for the model misjudging a club, most of all early in the season (see " : null}
                <Link href="/about/ladder" className="font-semibold text-ink underline">
                  How the ladder is projected
                </Link>
                {ladder.status !== "final" ? ")." : null}
              </>
            ) : (
              `Top ${ladder.finals_spots} play finals. Home-and-away games only.`
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <SeasonSelect seasons={seasons} season={ladder.season} />
          <ScaleSwitch pointsAvailable={ladder.points_per_elo !== null} />
        </div>
      </div>
      {/* Keyed by season so the finish strips grow in again when the season changes. */}
      <LadderTable key={ladder.season} ladder={ladder} />
    </Page>
  );
}
