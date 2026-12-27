import type { Metadata } from "next";

import { linkClass } from "@/components/fantasy-board";
import Link from "@/components/link";
import { Notice } from "@/components/notice";
import { OutOfPositionControls } from "@/components/out-of-position-controls";
import { OutOfPositionTable } from "@/components/out-of-position-table";
import {
  ApiError, getOutOfPosition, getOutOfPositionSeasons, type OutOfPositionBoard, type OutOfPositionSeason,
} from "@/lib/api";
import { roundLabel } from "@/lib/fantasy";
import { filterPlayers, OUT_OF_POSITION_PATH, outOfPositionHref, parseOutOfPositionParams } from "@/lib/out-of-position";

export const metadata: Metadata = {
  title: "DPP watch",
  description: "AFL Fantasy players in line for a new position (DPP or TPP): their role on the field differs from their listed position.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-4 px-4 pt-6 pb-16 sm:px-8 sm:pt-7 lg:px-12">
      {children}
    </main>
  );
}

export default async function OutOfPositionPage({ searchParams }: { searchParams: SearchParams }) {
  const params = parseOutOfPositionParams(await searchParams);
  let seasons: OutOfPositionSeason[];
  let board: OutOfPositionBoard | null;
  try {
    [seasons, board] = await Promise.all([
      getOutOfPositionSeasons(),
      getOutOfPosition({ season: params.season, round: params.round, window: params.window }).catch((error) => {
        if (error instanceof ApiError && (error.status === 404 || error.status === 422)) return null;
        throw error;
      }),
    ]);
  } catch {
    return (
      <Page>
        <Notice title="DPP watch is unavailable right now">
          The stats service isn&apos;t responding. Try again in a few minutes.
        </Notice>
      </Page>
    );
  }
  if (board === null) {
    return (
      <Page>
        <Notice title="Nothing for that season or round">
          DPP watch covers 2022 onward, up to the latest round played.{" "}
          <Link href={OUT_OF_POSITION_PATH} className={linkClass}>Go to the latest round</Link>.
        </Notice>
      </Page>
    );
  }
  const players = filterPlayers(board.players, params);
  const filtered = params.listed || params.playing || params.q;
  const empty = filtered ? "No one matches these filters." : "No one right now.";
  return (
    <Page>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">DPP watch · {board.season}</h1>
          <span className="cond px-1.5 py-0.5 text-xs tracking-wider ring-[1.5px] ring-ink ring-inset">
            {board.round === -1 ? `How they finished ${board.season - 1}` : `After ${roundLabel(board.round)}`}
          </span>
        </div>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          Players whose role over their last {board.window} games isn&apos;t one of their AFL Fantasy positions. Use it to
          spot who could gain a position (DPP or TPP) when AFL Fantasy updates them, usually after rounds 5, 11 and 17.
          Strong evidence is clear; Possible is an early sign.{" "}
          <Link href="/about/fantasy#dpp-watch" className={`${linkClass} whitespace-nowrap`}>How it works</Link>
        </p>
      </div>
      <OutOfPositionControls params={params} seasons={seasons} season={board.season} round={board.round} />
      {filtered ? (
        <Link href={outOfPositionHref(params, { listed: undefined, playing: undefined, q: undefined })}
              className={`${linkClass} self-start text-sm`}>Clear filters</Link>
      ) : null}
      <div className="mt-2 flex flex-col gap-10">
        <OutOfPositionTable id="targets" title="Targets" empty={empty} board={board}
                            players={players.filter((p) => p.group === "target")}
                            note="Playing a role that usually scores more for the same player." />
        <OutOfPositionTable id="careful" title="Be careful" empty={empty} board={board}
                            players={players.filter((p) => p.group === "careful")}
                            note="Playing a role that usually scores less, or no more, for the same player." />
      </div>
    </Page>
  );
}
