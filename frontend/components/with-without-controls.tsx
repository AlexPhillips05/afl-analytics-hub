"use client";

import { useRouter } from "next/navigation";

import Link from "@/components/link";
import { PlayerSearch } from "@/components/player-search";
import { Select } from "@/components/round-picker";
import { Cluster, segment } from "@/components/trends-controls";
import type { WithWithoutPlayer } from "@/lib/api";
import { team } from "@/lib/teams";
import { type Back, backLabel, BACKS, DEFAULT_BACK, departure, withWithoutHref, type WithWithoutParams } from "@/lib/with-without";

/** Which question: everyone else without a player, or one player without each teammate. The player carries over. */
export function WithWithoutViews({ params }: { params: WithWithoutParams }) {
  const views = [
    { label: "Who benefits", on: !params.view, view: undefined },
    { label: "One player", on: params.view === "player", view: "player" as const },
  ];
  return (
    <Cluster label="View" nav>
      {views.map((v) => (
        <Link key={v.label} href={withWithoutHref(params, { view: v.view })} scroll={false}
              aria-current={v.on ? "page" : undefined} className={segment(v.on)}>
          {v.label}
        </Link>
      ))}
    </Cluster>
  );
}

/** Club, player, look back and search; every change is a URL. `club` and `chosen` are missing until one is picked. */
export function WithWithoutControls({ params, clubs, club, mates, chosen, season }: {
  params: WithWithoutParams; clubs: string[]; club?: string; mates: Pick<WithWithoutPlayer, "player_id" | "name" | "left" | "now">[];
  chosen?: WithWithoutPlayer; season: number;
}) {
  const router = useRouter();
  const go = (o: Partial<WithWithoutParams>) => router.push(withWithoutHref(params, { q: undefined, ...o }), { scroll: false });
  const back = params.back ?? DEFAULT_BACK;
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-3 sm:flex sm:flex-wrap sm:items-end sm:gap-4">
      <div className="sm:w-[13rem]">
        <Select label="Club" value={club ?? ""} onChange={(v) => go({ club: v, player: undefined })}>
          {club ? null : <option value="">Choose a club</option>}
          {clubs.map((c) => <option key={c} value={c}>{team(c).name}</option>)}
        </Select>
      </div>
      <div className="sm:w-[14rem]">
        <Select label={params.view === "player" ? "Player" : "Missing player"} value={chosen?.player_id ?? ""}
                onChange={(v) => go({ player: v })}>
          {chosen ? null : <option value="">{club ? "Choose a player" : "Choose a club first"}</option>}
          {mates.map((p) => (
            <option key={p.player_id} value={p.player_id}>
              {p.left ? `${p.name} (${departure(p)!.replace(/^./, (c) => c.toLowerCase())})` : p.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="sm:w-[10rem]">
        <Select label="Look back" value={back}
                onChange={(v) => go({ back: v === DEFAULT_BACK ? undefined : (v as Back) })}>
          {BACKS.map((b) => <option key={b} value={b}>{backLabel(b, season)}</option>)}
        </Select>
      </div>
      <PlayerSearch q={params.q} hrefFor={(q) => withWithoutHref(params, { q })}
                    className="w-full sm:w-48 lg:max-w-60" />
    </div>
  );
}
