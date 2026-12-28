import type { Metadata } from "next";
import Link from "@/components/link";

import { DvpTable } from "@/components/dvp-table";
import { linkClass } from "@/components/fantasy-board";
import { Notice } from "@/components/notice";
import { RolesControls } from "@/components/roles-controls";
import { RolesGrid } from "@/components/roles-grid";
import { ApiError, getDvp, getRoleSeasons, getRoles, type DvpBoard, type RoleBoard, type RoleSeason } from "@/lib/api";
import { matchesSearch } from "@/lib/fantasy";
import { limitPlayers, parseRolesParams, sortPlayers, STAT_LABELS, type RoleStat } from "@/lib/roles";
import { team } from "@/lib/teams";

export const metadata: Metadata = {
  title: "Fantasy data",
  description: "AFL Fantasy points, defence vs position, centre bounce attendances, kick-ins and ruck contests for every AFL player, round by round.",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function Page({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[90rem] flex-col gap-4 px-4 pt-4 pb-16 sm:px-8 sm:pt-7 lg:px-12">
      {children}
    </main>
  );
}

/** An unknown season or club: no board, rather than an error. */
const missing = (error: unknown) => {
  if (error instanceof ApiError && (error.status === 404 || error.status === 422)) return null;
  throw error;
};

const HOW_TO: Record<RoleStat, string> = {
  fantasy: "AFL Fantasy points each game, or each player's share of his club's points.",
  dvp: "How AFL Fantasy players score against each club, by the position they were named in and compared with their own usual scores. A plus is a good match-up.",
  cba: "Share of his club's centre bounces each player attended, game by game.",
  kickins: "Kick-ins taken each game, and how often he played on from the square.",
  ruck: "Share of his club's ruck contests each player attended, game by game.",
};

export default async function RolesPage({ searchParams }: { searchParams: SearchParams }) {
  const params = parseRolesParams(await searchParams);
  let seasons: RoleSeason[];
  let board: RoleBoard | null = null;
  let dvp: DvpBoard | null = null;
  try {
    seasons = await getRoleSeasons();
    const season = params.season ?? seasons[0]?.season;
    if (season !== undefined) {
      if (params.stat === "dvp") dvp = await getDvp({ season }).catch(missing);
      else board = await getRoles({ season, stat: params.stat, team: params.team }).catch(missing);
    }
  } catch {
    return (
      <Page>
        <Notice title="Fantasy data is unavailable right now">
          The stats service isn&apos;t responding. Try again in a few minutes.
        </Notice>
      </Page>
    );
  }
  if (dvp !== null) {
    return (
      <Page>
        <div className="flex flex-col gap-2">
          <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">{STAT_LABELS.dvp}{params.pos ? ` · ${params.pos}` : ""} · {dvp.season}</h1>
          <p className="max-w-[72ch] text-sm leading-6 text-muted">
            {HOW_TO.dvp}{" "}
            <Link href="/about/fantasy#defence-vs-position" className={`${linkClass} whitespace-nowrap`}>How it&apos;s measured</Link>
          </p>
        </div>
        <RolesControls params={params} seasons={seasons} season={dvp.season} />
        <DvpTable board={dvp} params={params} />
      </Page>
    );
  }
  if (seasons.length === 0 || board === null) {
    return (
      <Page>
        <Notice title="No fantasy data for that season or club">
          Fantasy data covers 2021 onward.{" "}
          <Link href="/fantasy/data" className={linkClass}>Go to the latest season</Link>.
        </Notice>
      </Page>
    );
  }
  const sorted = sortPlayers(board.players.filter((p) => matchesSearch(p.name, params.q)), params);
  // All clubs draws the first 200 (Show more adds 200); a club or a search shows everyone.
  const players = limitPlayers(sorted, params);
  const scope = board.team ? team(board.team).name : "All clubs";
  return (
    <Page>
      <div className="flex flex-col gap-2">
        <h1 className="cond text-[1.75rem] leading-none sm:text-[2rem]">
          {/* The title is condensed caps: keep the plural's s lower case so it reads "CBAs", not "CBAS". */}
          {board.stat === "cba" ? <>CBA<span className="normal-case">s</span></> : STAT_LABELS[board.stat]} · {scope} ·{" "}
          {board.season}
        </h1>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">
          {HOW_TO[board.stat]}{" "}
          <Link href="/about/fantasy#fantasy-data" className={`${linkClass} whitespace-nowrap`}>How it&apos;s measured</Link>
        </p>
      </div>
      <RolesControls params={params} seasons={seasons} season={board.season} />
      <RolesGrid board={board} players={players} params={params} total={sorted.length} />
    </Page>
  );
}
