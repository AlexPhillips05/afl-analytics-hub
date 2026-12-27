import type { Metadata } from "next";
import Link from "@/components/link";

import { FINAL, LadderRoundPicker } from "@/components/ladder-round-picker";
import { LadderTable } from "@/components/ladder-table";
import { LocalDate } from "@/components/local-date";
import { Notice } from "@/components/notice";
import { ScaleSwitch } from "@/components/scale-switch";
import { SeasonSelect } from "@/components/season-select";
import { ApiError, getLadder, getLadderRounds, getLadderSeasons } from "@/lib/api";
import { parseTipsQuery } from "@/lib/home";
import { afterChip, defaultSortKey, parseLadderRound, parseLadderSort, sortLadder, statusLabel } from "@/lib/ladder";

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
  const params = await searchParams;
  const { season } = parseTipsQuery(params);
  const round = parseLadderRound(params.round);

  let seasons, ladder, rounds: number[];
  try {
    [seasons, ladder] = await Promise.all([getLadderSeasons(), getLadder({ season, round })]);
    rounds = await getLadderRounds(ladder.season);
  } catch (error) {
    const missing = error instanceof ApiError && error.status === 404;
    if (missing && round !== undefined) {
      return (
        <Page>
          <Notice title="No projection for that round">
            That round has no stored ladder projection.{" "}
            <Link href={season === undefined ? "/ladder" : `/ladder?season=${season}`} className="font-semibold text-ink underline">
              Go to the season&apos;s ladder
            </Link>
            .
          </Notice>
        </Page>
      );
    }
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

  const sort = parseLadderSort(params, ladder);
  // The round selected in the picker: the one asked for, else the live round on show, else the final ladder.
  const shownRound = round ?? (ladder.source === "live" ? ladder.after_round : null);
  const run = ladder.projection_run;
  return (
    <Page>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="flex min-w-0 grow basis-full flex-col gap-2 lg:basis-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Ladder · {ladder.season}</h1>
            <span className="cond px-1.5 py-0.5 text-xs tracking-wider ring-[1.5px] ring-ink ring-inset">
              {round !== undefined ? afterChip(round) : statusLabel(ladder)}
            </span>
          </div>
          <p className="max-w-[70ch] text-sm leading-6 text-muted">
            {ladder.source === "backtest" ? (
              "Reconstructed: past projections use ratings frozen at each round, with the team selections expected at the time."
            ) : run ? (
              <>
                Projected from {run.simulations.toLocaleString("en-AU")}{" "}
                simulations of the remaining games, using
                each game&apos;s tip (see{" "}
                <Link href="/about/ladder" className="font-semibold text-ink underline">
                  How the ladder is projected
                </Link>
                ).
                <br />
                Updated <LocalDate iso={run.generated_at} />.
              </>
            ) : (
              `Top ${ladder.finals_spots} play finals. Home-and-away games only.`
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-4">
          <SeasonSelect seasons={seasons} season={ladder.season} />
          {rounds.length > 0 ? (
            <LadderRoundPicker season={ladder.season} round={shownRound ?? FINAL}
                               rounds={rounds} finalRound={ladder.final_round ?? null} sort={sort} defaultKey={defaultSortKey(ladder)} />
          ) : null}
          <ScaleSwitch pointsAvailable={ladder.points_per_elo !== null} />
        </div>
      </div>
      {/* Keyed by season so the finish strips grow in again when the season changes. */}
      <LadderTable key={ladder.season} ladder={{ ...ladder, teams: sortLadder(ladder.teams, sort) }} sort={sort} round={round} />
    </Page>
  );
}
