"use client";

import { useRouter } from "next/navigation";

import Link from "@/components/link";
import { PlayerSearch } from "@/components/player-search";
import { Select } from "@/components/round-picker";
import { Cluster, segment } from "@/components/trends-controls";
import type { OutOfPositionSeason } from "@/lib/api";
import { roundLabel } from "@/lib/fantasy";
import {
  CALL_FILTER_LABELS, CALL_FILTERS, LISTED, outOfPositionHref, type OutOfPositionParams, PLAYED, ROLE_LABELS,
} from "@/lib/out-of-position";
import { DEFAULT_WINDOW, TREND_WINDOWS } from "@/lib/trends";

/** The page's two views: who is in line now, and AFL Fantasy's past updates against our calls. The season carries over
 * where the other view has it. */
export function OutOfPositionViews({ params, seasons, season }: {
  params: OutOfPositionParams; seasons: OutOfPositionSeason[]; season: number;
}) {
  const updated = seasons.some((s) => s.season === season && s.updates?.length);
  const views = [
    { label: "Watch list", on: !params.view, href: outOfPositionHref(params, { view: undefined }) },
    { label: "Position updates", on: params.view === "updates",
      href: outOfPositionHref(params, { view: "updates", season: updated ? params.season : undefined }) },
  ];
  return (
    <Cluster label="View" nav>
      {views.map((v) => (
        <Link key={v.label} href={v.href} scroll={false} aria-current={v.on ? "page" : undefined} className={segment(v.on)}>
          {v.label}
        </Link>
      ))}
    </Cluster>
  );
}

function RecentGames({ params, label = "Recent games" }: { params: OutOfPositionParams; label?: string }) {
  const chosen = params.window ?? DEFAULT_WINDOW;
  return (
    <Cluster label={label}>
      {TREND_WINDOWS.map((w) => (
        <Link key={w} href={outOfPositionHref(params, { window: w === DEFAULT_WINDOW ? undefined : w })} scroll={false}
              aria-current={chosen === w ? "true" : undefined} className={segment(chosen === w, "min-w-11 justify-center")}>
          {`Last ${w}`}
        </Link>
      ))}
    </Cluster>
  );
}

/** The Position updates view: season (only those with an update), recent games, our call and search. */
export function PositionUpdatesControls({ params, seasons, season }: {
  params: OutOfPositionParams; seasons: OutOfPositionSeason[]; season: number;
}) {
  const router = useRouter();
  const go = (o: Partial<OutOfPositionParams>) => router.push(outOfPositionHref(params, o), { scroll: false });
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-3 sm:flex sm:flex-wrap sm:items-end sm:gap-4">
      <div className="sm:w-[8rem]">
        <Select label="Season" value={season} onChange={(v) => go({ season: Number(v) })}>
          {seasons.filter((s) => s.updates?.length).map((s) => <option key={s.season} value={s.season}>{s.season}</option>)}
        </Select>
      </div>
      <div className="sm:w-[10rem]">
        <Select label="Our call" value={params.call ?? ""} onChange={(v) => go({ call: CALL_FILTERS.find((c) => c === v) })}>
          <option value="">Any</option>
          {CALL_FILTERS.map((c) => <option key={c} value={c}>{CALL_FILTER_LABELS[c]}</option>)}
        </Select>
      </div>
      <div className="col-span-2"><RecentGames params={params} label="Our call based on" /></div>
      <PlayerSearch q={params.q} hrefFor={(q) => outOfPositionHref(params, { q })}
                    className="col-span-2 w-full sm:w-48 lg:max-w-60" />
    </div>
  );
}

/** Season, round, recent games, listed position, role played and search; every change is a URL. */
export function OutOfPositionControls({ params, seasons, season, round }: {
  params: OutOfPositionParams; seasons: OutOfPositionSeason[]; season: number; round: number;
}) {
  const router = useRouter();
  const go = (o: Partial<OutOfPositionParams>) => router.push(outOfPositionHref(params, o), { scroll: false });
  const rounds = seasons.find((s) => s.season === season)?.rounds ?? [round];
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-3 sm:flex sm:flex-wrap sm:items-end sm:gap-4">
      <div className="sm:w-[8rem]">
        <Select label="Season" value={season} onChange={(v) => go({ season: Number(v), round: undefined })}>
          {seasons.map((s) => <option key={s.season} value={s.season}>{s.season}</option>)}
        </Select>
      </div>
      <div className="sm:w-[11rem]">
        <Select label="After round" value={round} onChange={(v) => go({ season, round: Number(v) })}>
          {rounds.map((r) => <option key={r} value={r}>{roundLabel(r)}</option>)}
        </Select>
      </div>
      <div className="col-span-2">
        <RecentGames params={params} />
      </div>
      <div className="sm:w-[8rem]">
        <Select label="Listed as" value={params.listed ?? ""}
                onChange={(v) => go({ listed: LISTED.find((p) => p === v) })}>
          <option value="">Any</option>
          {LISTED.map((p) => <option key={p} value={p}>{p}</option>)}
        </Select>
      </div>
      <div className="sm:w-[12rem]">
        <Select label="Playing as" value={params.playing ?? ""}
                onChange={(v) => go({ playing: PLAYED.find((p) => p === v) })}>
          <option value="">Any</option>
          {PLAYED.map((p) => <option key={p} value={p}>{ROLE_LABELS[p]}</option>)}
        </Select>
      </div>
      <PlayerSearch q={params.q} hrefFor={(q) => outOfPositionHref(params, { q })}
                    className="col-span-2 w-full sm:w-48 lg:max-w-60" />
    </div>
  );
}
