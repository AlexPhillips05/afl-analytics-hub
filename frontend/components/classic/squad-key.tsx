import { ChangeValue } from "@/components/change-value";
import { RoleEdge } from "@/components/classic/player-box";
import { PencilIcon, TossUpIcon } from "@/components/icons";
import { moneyChange } from "@/lib/classic";
import { SHORT_GAME } from "@/lib/classic-squad/emergencies";
import type { PriceChange } from "@/lib/classic-squad/show";
import { CLOSE } from "@/lib/classic-squad/swaps";

const ITEM = "flex items-center gap-1.5";

/** What the squad shows, over it: whose projections these are and that they can be changed, then what each mark means. */
export function SquadKey({ round, price, past = null }: {
  /** The round on show. */
  round: number | undefined;
  /** The price change on show; null when there is none. */
  price: PriceChange | null;
  /** The round on show has been played. `kept`: with the squad this browser had going into it. */
  past?: { kept: boolean } | null;
}) {
  if (past) {
    return (
      <div className="flex flex-col gap-2 text-xs leading-[18px] text-muted">
        <p className="text-[13px]">
          <b className="font-semibold text-ink">
            {past.kept ? `Your squad going into Round ${round}.` : "This is the squad on show now."}
          </b>{" "}
          {past.kept ? "It is the last one open in this browser before the first bounce."
            : `This browser has no squad from before Round ${round}, so these points are only a guide.`}
        </p>
        <ul aria-label="Key" className="flex flex-wrap gap-x-3.5 gap-y-1">
          <li className={ITEM}>
            <span className="cond text-lg leading-[18px] text-ink">97</span> Points scored in Round {round}
          </li>
          <li className={ITEM}><b className="font-semibold text-ink">proj 94</b> What we projected</li>
          <li className={ITEM}><ChangeValue text={moneyChange(20_000)} /> Real price change after Round {round}</li>
          <li className={ITEM}><RoleEdge role="C" /> Captain</li>
          <li className={ITEM}><RoleEdge role="VC" /> Vice-captain</li>
          <li className={ITEM}>
            <RoleEdge role="E" /> Emergency: on for a team-mate under {SHORT_GAME}% time on ground (TOG), if he scored more
          </li>
        </ul>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 text-xs leading-[18px] text-muted">
      <p className="text-[13px]">
        <PencilIcon className="mr-1 inline size-3.5 align-[-2px] text-ink" />
        <b className="font-semibold text-ink">This squad is only as good as its projections.</b>{" "}
        Disagree with one? Open the player and enter your own.
      </p>
      <ul aria-label="Key" className="flex flex-wrap gap-x-3.5 gap-y-1">
        <li className={ITEM}>
          <span className="cond text-lg leading-[18px] text-ink">97</span>
          Points in Round {round ?? "–"}, if he plays
        </li>
        <li className={ITEM}>
          <TossUpIcon className="size-3.5 text-ink" />
          Toss-up: a swap costs under {CLOSE} points a round
        </li>
        {price ? (
          <li className={ITEM}>
            <ChangeValue text={moneyChange(20_000)} />
            {price === "next" ? "Projected price change" : "Price change after the last round"}
          </li>
        ) : null}
        <li className={ITEM}><RoleEdge role="C" /> Captain</li>
        <li className={ITEM}><RoleEdge role="VC" /> Vice-captain</li>
        <li className={ITEM}><RoleEdge role="E" /> Emergency</li>
      </ul>
    </div>
  );
}
