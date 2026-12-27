"use client";

import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useId } from "react";

import { PlayerSearch } from "@/components/player-search";
import { Select } from "@/components/round-picker";
import { SEGMENT, segmentState } from "@/components/segmented";
import type { RoleSeason } from "@/lib/api";
import { DVP_LAST, DVP_POSITIONS, ROLE_STATS, rolesHref, showOptions, STAT_LABELS, type RolesParams, type RolesShow, type RoleStat } from "@/lib/roles";
import { TEAMS } from "@/lib/teams";

const segment = (on: boolean) => `${SEGMENT} ${segmentState(on)}`;
// Clubs by the name users see ("Western Bulldogs"), valued by the AFL Tables key the API takes ("Footscray").
const CLUBS = Object.entries(TEAMS).sort((a, b) => a[1].name.localeCompare(b[1].name));

const SHOW_LABELS: Record<RolesShow, string> = { share: "Share", count: "Count", diff: "vs average" };

function Cluster({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} className="flex flex-col gap-1">
      <span id={id} className="text-xs font-semibold text-muted">{label}</span>
      <div className="flex">{children}</div>
    </div>
  );
}

/** Stat, season, club, share/count and search; every change is a URL. Defence vs position lists clubs, not players, so it
 * swaps the club select and the search for Position and Season | Last 5 switches. */
export function RolesControls({ params, seasons, season }: { params: RolesParams; seasons: RoleSeason[]; season: number }) {
  const router = useRouter();
  const go = (o: Partial<RolesParams>) => router.push(rolesHref(params, o), { scroll: false });
  const dvp = params.stat === "dvp";
  return (
    <div className="flex flex-col gap-4">
      <div className={`grid gap-2 ${dvp ? "grid-cols-[1fr_7rem]" : "grid-cols-2"} sm:flex sm:items-end sm:gap-4`}>
        <div className={`${dvp ? "" : "col-span-2"} w-full sm:w-[14rem]`}>
          <Select label="Stat" value={params.stat} onChange={(v) => go({ stat: v as RoleStat })}>
            {ROLE_STATS.map((s) => <option key={s} value={s}>{STAT_LABELS[s]}</option>)}
          </Select>
        </div>
        <div className="w-full sm:w-[9rem]">
          <Select label="Season" value={season} onChange={(v) => go({ season: Number(v) })}>
            {seasons.map((s) => <option key={s.season} value={s.season}>{s.season}</option>)}
          </Select>
        </div>
        {dvp ? null : (
          <div className="w-full sm:w-[13rem]">
            <Select label="Club" value={params.team ?? ""} onChange={(v) => go({ team: v || undefined })}>
              <option value="">All clubs</option>
              {CLUBS.map(([key, t]) => <option key={key} value={key}>{t.name}</option>)}
            </Select>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3 sm:gap-x-6">
        <Cluster label="Show">
          {showOptions(params.stat).map((v) => (
            <Link key={v} href={rolesHref(params, { show: v })} scroll={false}
                  aria-current={params.show === v ? "true" : undefined} className={`${segment(params.show === v)} whitespace-nowrap`}>
              {dvp && v === "count" ? "Points" : SHOW_LABELS[v]}
            </Link>
          ))}
        </Cluster>
        {dvp ? (
          <>
            <Cluster label="Position">
              {DVP_POSITIONS.map((p) => {
                const pos = p === "ALL" ? undefined : p;
                return (
                  <Link key={p} href={rolesHref(params, { pos })} scroll={false}
                        aria-current={params.pos === pos ? "true" : undefined} className={segment(params.pos === pos)}>
                    {pos ?? "All"}
                  </Link>
                );
              })}
            </Cluster>
            {/* One position's grid has every round and its own Last 5 column. */}
            {params.pos ? null : (
              <Cluster label="Games">
                {[undefined, DVP_LAST].map((last) => (
                  <Link key={last ?? "season"} href={rolesHref(params, { last })} scroll={false}
                        aria-current={params.last === last ? "true" : undefined}
                        className={`${segment(params.last === last)} whitespace-nowrap`}>
                    {last ? `Last ${last}` : "Season"}
                  </Link>
                ))}
              </Cluster>
            )}
          </>
        ) : (
          <PlayerSearch q={params.q} hrefFor={(q) => rolesHref(params, { q })} className="w-full sm:w-48 lg:max-w-60" />
        )}
      </div>
    </div>
  );
}
