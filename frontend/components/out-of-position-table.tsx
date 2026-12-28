import Link from "@/components/link";

import { FantasyPositionTags } from "@/components/fantasy-position-tags";
import { ClubChip } from "@/components/fantasy-round-games";
import type { OutOfPositionBoard, OutOfPositionPlayer, PlayedRole, RoleReason, RoleSwap } from "@/lib/api";
import { possibleReason, reasons, ROLE_CHIP, swapReason } from "@/lib/out-of-position";
import { team } from "@/lib/teams";
import { rankingsPlayerHref } from "@/lib/trends";

export const head = "border-b border-rule pb-2 align-bottom text-xs font-semibold tracking-wide uppercase text-muted";
export const cell = "border-b border-rule py-2.5 align-top";

/** Strong is filled ink, possible outlined: strength by weight, not a colour (nothing here is the model's call). */
export function Evidence({ level }: { level: OutOfPositionPlayer["evidence"] }) {
  return (
    <span className={`cond px-1.5 text-xs leading-5 tracking-wide ${
      level === "strong" ? "bg-ink text-ground" : "text-muted ring-1 ring-rule-strong ring-inset"}`}>
      {level === "strong" ? "Strong" : "Possible"}
    </span>
  );
}

/** The role as the position chip it would earn, so it reads against his listed chips; a midfielder's kind in words. */
function Role({ role }: { role: PlayedRole }) {
  const { position, kind } = ROLE_CHIP[role];
  return (
    <span className="flex items-center gap-1.5 font-semibold">
      <FantasyPositionTags positions={[position]} />{kind ? <>{" "}{kind}</> : null}
    </span>
  );
}

/** Why the role may have changed: teammates out, or one who moved the other way. A coincidence in time, so "possible",
 * and it says when there is nothing. */
export function Why({ reason, swap, preseason }: { reason: RoleReason | null; swap: RoleSwap | null; preseason: boolean }) {
  const line = "mt-1 block max-w-[60ch] text-xs leading-[1.125rem]";
  if (!reason && !swap) return <span className={`${line} text-muted`}>No clear reason in the team list</span>;
  const out = reason ? possibleReason(reason, preseason) : null;
  const swapped = swap ? swapReason(swap, preseason) : "";
  return (
    <span className={line}>
      <strong className="font-semibold">Possible reason:</strong>{" "}
      {out ? <>{out.missing}{" "}<span className="text-muted">{out.shares}</span></> : swapped}
      {out && swap ? ` Also ${swapped}` : null}
    </span>
  );
}

/** One group of players. Three columns, so it fits a phone: who, what he is playing and why, and what he scores. */
export function OutOfPositionTable({ id, title, note, empty, players, board }: {
  id: string; title: string; note: string; empty: string; players: OutOfPositionPlayer[]; board: OutOfPositionBoard;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="cond text-xl leading-none">{title} <span className="text-muted">{players.length}</span></h2>
        <p className="max-w-[72ch] text-sm leading-6 text-muted">{note}</p>
      </div>
      {players.length === 0 ? <p className="border-t border-rule pt-3 text-sm">{empty}</p> : (
        <table aria-labelledby={id} className="w-full max-w-[64rem] border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th scope="col" className={`${head} pr-3 text-left sm:w-[19rem]`}>Player</th>
              <th scope="col" className={`${head} pr-3 text-left`}>Playing as</th>
              <th scope="col" className={`${head} text-right sm:w-[9rem]`}>Last {board.window} avg</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => {
              const club = team(p.team);
              const typical = board.typical[p.compared_with];
              return (
                <tr key={p.player_id} data-player={p.player_id}>
                  <th scope="row" className={`${cell} pr-3 text-left font-semibold`}>
                    <Link href={rankingsPlayerHref(board.season, board.round, p.player_id)} className="hover:underline">{p.name}</Link>
                    <span className="mt-1 flex flex-wrap items-center gap-1.5">
                      <ClubChip club={club} colour={club.colour} />
                      <span className="sr-only">{club.name}, listed as </span>
                      <FantasyPositionTags positions={p.listed} />
                    </span>
                  </th>
                  <td className={`${cell} pr-3`}>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Role role={p.role} />{" "}
                      <Evidence level={p.evidence} />
                    </span>
                    <span className="mt-1 flex flex-col text-xs leading-[1.125rem] text-muted sm:flex-row sm:flex-wrap sm:gap-x-4">
                      {reasons(p).map((r) => <span key={r}>{r}</span>)}
                    </span>
                    <Why reason={p.reason} swap={p.swap} preseason={board.round === -1} />
                  </td>
                  <td className={`${cell} text-right tabular-nums`}>
                    <span className="font-semibold">{p.recent_avg.toFixed(1)}</span>
                    {typical === null ? null : (
                      <span className="mt-1 block text-xs leading-[1.125rem] whitespace-nowrap text-muted">{p.compared_with} avg {typical.toFixed(0)}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
