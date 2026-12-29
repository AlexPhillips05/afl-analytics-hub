// Choosing which slot one of the user's players fills (a DEF/MID as a DEF, say). Pure; placeTeam (lib/draft/team.ts)
// then places everyone else around the choices.
import { type DraftTeam, eligibleGroups } from "@/lib/draft/team";
import type { SlotGroup } from "@/lib/draft/types";
import type { MockDraft } from "@/lib/mock/types";

const groupOf = (team: DraftTeam, id: string) => team.slots.find((s) => s.playerId === id)?.group;

/** The slot groups he could move to: those the league has and his positions allow, but for the one he is in. */
export const moveOptions = (id: string, positions: string[], team: DraftTeam): SlotGroup[] =>
  eligibleGroups(positions).filter((g) => g !== groupOf(team, id) && team.slots.some((s) => s.group === g));

/** He goes to `group` and stays there. If chosen players already fill it, one of them goes back to placing himself:
 * one who can take the mover's old slot if there is one. */
export function moveTo(draft: MockDraft, id: string, group: SlotGroup, team: DraftTeam): MockDraft {
  const pins = { ...draft.pins, [id]: group };
  const slots = team.slots.filter((s) => s.group === group);
  const chosen = slots.flatMap((s) => (s.pinned && s.playerId !== null && s.playerId !== id ? [s.playerId] : []));
  if (chosen.length > 0 && chosen.length === slots.length) {
    const from = groupOf(team, id);
    const fits = (other: string) => from !== undefined
      && eligibleGroups(draft.market.find((p) => p.id === other)!.positions).includes(from);
    delete pins[chosen.find(fits) ?? chosen[chosen.length - 1]];
  }
  return { ...draft, pins };
}
