"use client";

import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useId } from "react";

import { PlayerSearch } from "@/components/player-search";
import { Select } from "@/components/round-picker";
import { SEGMENT, segmentState } from "@/components/segmented";
import type { TrendSeason } from "@/lib/api";
import { POSITIONS, roundLabel } from "@/lib/fantasy";
import {
  DEFAULT_MEASURE, MEASURE_LABELS, ROLE_MEASURES, STAT_MEASURES, TREND_VIEWS, TREND_WINDOWS, VIEW_LABELS,
  trendsHref, type TrendsParams,
} from "@/lib/trends";

export const segment = (on: boolean, extra = "") => `${SEGMENT} ${extra} ${segmentState(on)}`;

/** A labelled cluster of joined segments, as on Rankings: a small muted label above the buttons. */
export function Cluster({ label, nav = false, children }: { label: string; nav?: boolean; children: ReactNode }) {
  const id = useId();
  const Tag = nav ? "nav" : "div";
  return (
    <Tag {...(nav ? {} : { role: "group" })} aria-labelledby={id} className="flex flex-col gap-1">
      <span id={id} className="text-xs font-semibold text-muted">{label}</span>
      <div className="flex">{children}</div>
    </Tag>
  );
}

/** Season, round, view, direction, window, position, measure and search; every change is a URL. */
export function TrendsControls({ params, seasons, season, round }: {
  params: TrendsParams; seasons: TrendSeason[]; season: number; round: number;
}) {
  const router = useRouter();
  const go = (o: Partial<TrendsParams>) => router.push(trendsHref(params, o), { scroll: false });
  const rounds = [...(seasons.find((s) => s.season === season)?.rounds ?? [round])].sort((a, b) => a - b);
  const measures = params.view === "role" ? ROLE_MEASURES : params.view === "stats" ? STAT_MEASURES : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end sm:gap-4">
        <div className="w-full sm:w-[11.5rem]">
          <Select label="Season" value={season} onChange={(v) => go({ season: Number(v), round: undefined })}>
            {seasons.map((s) => (
              <option key={s.season} value={s.season}>{s.source === "backtest" ? `${s.season} (backtest)` : s.season}</option>
            ))}
          </Select>
        </div>
        <div className="w-full sm:w-[11rem]">
          <Select label="After round" value={round} onChange={(v) => go({ round: Number(v) })}>
            {rounds.map((r) => <option key={r} value={r}>{roundLabel(r)}</option>)}
          </Select>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3 sm:gap-x-6">
        <Cluster label="View" nav>
          {TREND_VIEWS.map((v) => (
            <Link key={v} href={trendsHref(params, { view: v })} scroll={false}
                  aria-current={params.view === v ? "page" : undefined} className={segment(params.view === v)}>
              {VIEW_LABELS[v]}
            </Link>
          ))}
        </Cluster>
        <Cluster label="Direction">
          {(["up", "down"] as const).map((d) => (
            <Link key={d} href={trendsHref(params, { direction: d })} scroll={false}
                  aria-current={params.direction === d ? "true" : undefined} className={segment(params.direction === d)}>
              {d === "up" ? "Rising" : "Falling"}
            </Link>
          ))}
        </Cluster>
        <Cluster label="Recent games">
          {TREND_WINDOWS.map((w) => (
            <Link key={w} href={trendsHref(params, { window: w })} scroll={false}
                  aria-current={params.window === w ? "true" : undefined}
                  className={segment(params.window === w, "min-w-11 justify-center")}>
              {`Last ${w}`}
            </Link>
          ))}
        </Cluster>
        <Cluster label="Position">
          {POSITIONS.map((p) => (
            <Link key={p} href={trendsHref(params, { position: p })} scroll={false}
                  aria-current={params.position === p ? "true" : undefined}
                  className={segment(params.position === p, "min-w-11 justify-center")}>
              {p === "ALL" ? "All" : p}
            </Link>
          ))}
        </Cluster>
        {measures ? (
          <div className="w-[14rem]">
            <Select label="Measure" value={params.measure ?? DEFAULT_MEASURE[params.view as "role" | "stats"]}
                    onChange={(v) => go({ measure: v })}>
              {measures.map((m) => <option key={m} value={m}>{MEASURE_LABELS[m]}</option>)}
            </Select>
          </div>
        ) : null}
        <PlayerSearch q={params.q} hrefFor={(q) => trendsHref(params, { q })}
                      className="w-full sm:w-48 lg:max-w-60" />
      </div>
    </div>
  );
}
