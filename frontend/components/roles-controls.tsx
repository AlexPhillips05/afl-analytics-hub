"use client";

import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useId } from "react";

import { PlayerSearch } from "@/components/player-search";
import { Select } from "@/components/round-picker";
import { SEGMENT, segmentState } from "@/components/segmented";
import type { RoleSeason } from "@/lib/api";
import { ROLE_STATS, rolesHref, STAT_LABELS, STAT_SHORT, type RolesParams } from "@/lib/roles";
import { TEAMS } from "@/lib/teams";

const segment = (on: boolean) => `${SEGMENT} ${segmentState(on)}`;
// Clubs by the name users see ("Western Bulldogs"), valued by the AFL Tables key the API takes ("Footscray").
const CLUBS = Object.entries(TEAMS).sort((a, b) => a[1].name.localeCompare(b[1].name));

function Cluster({ label, nav = false, children }: { label: string; nav?: boolean; children: ReactNode }) {
  const id = useId();
  const Tag = nav ? "nav" : "div";
  return (
    <Tag {...(nav ? {} : { role: "group" })} aria-labelledby={id} className="flex flex-col gap-1">
      <span id={id} className="text-xs font-semibold text-muted">{label}</span>
      <div className="flex">{children}</div>
    </Tag>
  );
}

/** Stat, club, season, share/count and search; every change is a URL. */
export function RolesControls({ params, seasons, season }: { params: RolesParams; seasons: RoleSeason[]; season: number }) {
  const router = useRouter();
  const go = (o: Partial<RolesParams>) => router.push(rolesHref(params, o), { scroll: false });
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:flex sm:items-end sm:gap-4">
        <div className="w-full sm:w-[13rem]">
          <Select label="Club" value={params.team ?? ""} onChange={(v) => go({ team: v || undefined })}>
            <option value="">All clubs</option>
            {CLUBS.map(([key, t]) => <option key={key} value={key}>{t.name}</option>)}
          </Select>
        </div>
        <div className="w-full sm:w-[9rem]">
          <Select label="Season" value={season} onChange={(v) => go({ season: Number(v) })}>
            {seasons.map((s) => <option key={s.season} value={s.season}>{s.season}</option>)}
          </Select>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3 sm:gap-x-6">
        <Cluster label="Stat" nav>
          {ROLE_STATS.map((s) => (
            <Link key={s} href={rolesHref(params, { stat: s })} scroll={false}
                  aria-current={params.stat === s ? "page" : undefined}
                  className={`${segment(params.stat === s)} whitespace-nowrap max-sm:px-2.5`}>
              {/* Phones: a short one-line label (four tabs fit 361px); the full name stays the link's name. */}
              <span aria-hidden="true" className="sm:hidden">{STAT_SHORT[s]}</span>
              <span className="max-sm:sr-only">{STAT_LABELS[s]}</span>
            </Link>
          ))}
        </Cluster>
        <Cluster label="Show">
          {(["share", "count"] as const).map((v) => (
            <Link key={v} href={rolesHref(params, { show: v })} scroll={false}
                  aria-current={params.show === v ? "true" : undefined} className={segment(params.show === v)}>
              {v === "share" ? "Share" : "Count"}
            </Link>
          ))}
        </Cluster>
        <PlayerSearch q={params.q} hrefFor={(q) => rolesHref(params, { q })} className="w-full sm:w-48 lg:max-w-60" />
      </div>
    </div>
  );
}
