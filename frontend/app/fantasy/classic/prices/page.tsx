import type { Metadata } from "next";

import { ClassicSwitch } from "@/components/classic/classic-switch";
import { ClassicControls } from "@/components/classic-controls";
import { ClassicTable } from "@/components/classic-table";
import { linkClass } from "@/components/fantasy-board";
import Link from "@/components/link";
import { Notice } from "@/components/notice";
import { ApiError, type ClassicBoard, getClassic } from "@/lib/api";
import { classicRows, parseClassicParams } from "@/lib/classic";

export const metadata: Metadata = {
  title: "Classic prices",
  description: "AFL Fantasy Classic prices beside our projected averages.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-4 px-4 pt-4 pb-16 sm:px-8 sm:pt-7 lg:px-12">
      {children}
    </main>
  );
}

export default async function ClassicPage({ searchParams }: { searchParams: SearchParams }) {
  const params = parseClassicParams(await searchParams);
  let board: ClassicBoard;
  try {
    board = await getClassic();
  } catch (error) {
    const none = error instanceof ApiError && error.status === 404;
    return (
      <Page>
        <ClassicSwitch on="prices" />
        <Notice title={none ? "No Classic prices yet" : "Classic prices are unavailable right now"}>
          {none ? "They appear here once AFL Fantasy opens the season."
            : "The stats service isn't responding. Try again in a few minutes."}
        </Notice>
      </Page>
    );
  }
  const asAt = new Date(board.as_at).toLocaleDateString("en-AU", {
    day: "numeric", month: "long", timeZone: "Australia/Sydney",
  });
  // The formula's figures can be switched off (real prices disagreeing with it): promise only what the table has.
  const values = board.players.some((p) => p.value !== null);
  const projected = board.players.some((p) => p.ahead.some((a) => a !== null));
  return (
    <Page>
      <div className="flex flex-col gap-2">
        <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">Classic prices · {board.season}</h1>
        <ClassicSwitch on="prices" />
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          {values
            ? "The average each price stands for, beside the average we project. Value is the gap: a plus means we "
              + "expect him to score more than he is priced at, when he plays. Read it beside Games: many of the biggest "
              + "gaps are cheap players we expect to play only a few."
            : "Each AFL Fantasy Classic price beside the average we project."}{" "}
          <Link href="/about/fantasy#classic" className={`${linkClass} whitespace-nowrap`}>How it works</Link>
        </p>
        <p className="max-w-[72ch] text-xs leading-5 text-muted">
          Prices and ownership: AFL Fantasy, as at {asAt}
          {board.old ? ", and may be out of date" : ""}. Every other figure is ours.
          {projected
            ? " Projected prices are a rough guide: the small figures under each are the range it should land in 8 times "
              + "in 10."
            : null}
        </p>
      </div>
      <ClassicControls params={params} />
      <ClassicTable board={board} players={classicRows(board.players, params)} params={params} />
    </Page>
  );
}
