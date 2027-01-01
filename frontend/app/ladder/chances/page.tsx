import type { Metadata } from "next";

import { ChancesView } from "@/components/chances-view";
import Link from "@/components/link";
import { LocalDate } from "@/components/local-date";
import { Notice } from "@/components/notice";
import { ApiError, getChances, getChancesSeasons } from "@/lib/api";
import { chancesStatus, parseMeasure } from "@/lib/chances";
import { parseTipsQuery } from "@/lib/home";

export const metadata: Metadata = {
  title: "Season chances",
  description: "Each AFL club's chance of making finals, the Grand Final and winning the flag, round by round.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-6 px-4 pt-7 pb-16 sm:px-8 sm:pt-9 lg:px-12">
      {children}
    </main>
  );
}

export default async function ChancesPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { season } = parseTipsQuery(params);

  let seasons, chances;
  try {
    [seasons, chances] = await Promise.all([getChancesSeasons(), getChances({ season })]);
  } catch (error) {
    const missing = error instanceof ApiError && error.status === 404;
    return (
      <Page>
        <Notice title={missing ? "No chances for that season" : "Season chances are unavailable right now"}>
          {missing ? (
            <>
              Chances go back to 2022.{" "}
              <Link href="/ladder/chances" className="font-semibold text-ink underline">Go to this season&apos;s</Link>.
            </>
          ) : (
            "The ladder service isn't responding. Try again in a few minutes."
          )}
        </Notice>
      </Page>
    );
  }

  return (
    <Page>
      <ChancesView
        key={chances.season}
        chances={chances}
        seasons={seasons}
        initialMeasure={parseMeasure(params.measure)}
        intro={
          <div className="flex min-w-0 grow basis-full flex-col gap-2 lg:basis-0">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Season chances · {chances.season}</h1>
              <span className="cond px-1.5 py-0.5 text-xs tracking-wider ring-[1.5px] ring-ink ring-inset">
                {chancesStatus(chances)}
              </span>
            </div>
            <p className="max-w-[70ch] text-sm leading-6 text-muted">
              {chances.source === "backtest" ? (
                "Reconstructed: each round's chances use only what was known at the time. "
              ) : (
                <>Updated <LocalDate iso={chances.generated_at} />. </>
              )}
              Pick clubs from the list to show or hide their lines.{" "}
              <Link href="/about/ladder#finals-chances" className="font-semibold whitespace-nowrap text-ink underline">
                How the chances work
              </Link>
            </p>
          </div>
        }
      />
    </Page>
  );
}
