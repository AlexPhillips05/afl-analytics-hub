import { useId } from "react";

import { SETTING_NAMES } from "@/components/classic/labels";
import type { SquadControl } from "@/components/classic/use-squad";
import { ExportIcon, UndoIcon } from "@/components/icons";
import { ICON_ACTION, SEGMENT, segmentState } from "@/components/segmented";
import { money } from "@/lib/classic";
import type { SettingName } from "@/lib/classic-squad/state";

export type SquadViewName = "ground" | "list";
const ACTION = "flex h-10 items-center border-[1.5px] border-rule-strong bg-surface px-2 text-sm font-semibold "
  + "whitespace-nowrap sm:px-2.5 transition-colors duration-150 "
  + "not-disabled:hover:bg-ground disabled:cursor-not-allowed disabled:opacity-40";

function Figure({ name, short = name, dim, children, model = false, className = "" }: {
  name: string;
  /** Its name on phones, where the four share a line. */
  short?: string;
  /** Still the last squad's, while the next is worked out. */
  dim: boolean; children: React.ReactNode; model?: boolean; className?: string;
}) {
  return (
    <div className={`flex flex-col justify-between gap-0.5 transition-opacity duration-150 ${
      dim ? "opacity-50" : ""} ${className}`}>
      <dt className="text-xs leading-[1.15] font-semibold whitespace-nowrap text-muted">
        {short === name ? name
          : <><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{name}</span></>}
      </dt>
      <dd className={`cond self-start text-lg leading-[1.05] normal-case! max-[359px]:text-[15px]
        sm:text-[1.625rem] xl:text-[1.375rem]
        wide:text-[1.625rem] ${model
        ? "marker-edge bg-marker px-[7px] py-px text-marker-ink" : "py-px"}`}>
        {children}
      </dd>
    </div>
  );
}

/** The squad's four figures (they stay under the top of the screen on phones), then how it is shown and set. */
export function SquadBar({ squad, cap, to, priced, dim, view, held, build, onView, onExport }: {
  squad: SquadControl; cap: number;
  /** The last of the next six rounds. */
  to: number;
  priced: boolean; dim: boolean; view: SquadViewName;
  /** The choice between ground and list isn't read yet. */
  held: boolean;
  /** One more button, at the end. */
  build: React.ReactNode;
  onView: (v: SquadViewName) => void; onExport: () => void;
}) {
  const { act, figures, stage, state, trades } = squad;
  const settingId = useId();
  const viewId = useId();
  // The starting cap is for starting squads: a team has its bank, and one being filled in no limit.
  const left = stage === "setup" ? null : trades ? trades.bank : figures && cap - figures.cost;
  /** Our squad, with the visitor's team kept: the same button goes back to it, never to an empty squad. */
  const kept = squad.ours && state.aside !== null;
  const swap = () => {
    // Before a team is set nothing else keeps what he has filled in.
    if (stage === "setup" && !squad.madeTheirs && Object.keys(squad.shown?.slots ?? {}).length > 0
      && !window.confirm("Use our squad instead? This clears the team you are filling in. You can undo it.")) return;
    act({ type: kept ? "myTeam" : squad.ours ? "startEmpty" : "useOurs" });
  };
  return (
    <div className="contents sm:flex sm:flex-wrap sm:items-end sm:gap-x-4 sm:gap-y-3 sm:border-t-[1.5px]
      sm:border-b sm:border-t-rule-strong sm:py-2">
      {/* Each is as wide as its longest figure, so nothing wraps or moves as they change. */}
      <dl className="sticky top-0 z-10 -mx-4 flex min-w-0 justify-between gap-x-2.5 bg-ground px-4 py-2
        shadow-[inset_0_1.5px_var(--rule-strong),inset_0_-1px_var(--rule)]
        sm:static sm:mx-0 sm:mr-auto sm:justify-start sm:gap-x-4 sm:p-0 sm:shadow-none">
        <Figure name={`Points a round to R${to}`} short="Points a round" dim={dim} model>
          {figures ? Math.round(figures.points).toLocaleString("en-AU") : "–"}
        </Figure>
        <Figure name="Team value" dim={dim} className="min-w-[4.25rem] max-[359px]:min-w-0">
          {figures ? money(figures.cost) : "–"}
        </Figure>
        <Figure name="Bank" dim={dim}
                className="min-w-[3.75rem] max-[359px]:min-w-[3.25rem] sm:min-w-24 xl:min-w-20 wide:min-w-24">
          {left === null ? "–" : left < 0 ? <span className="text-down">−{money(-left)}</span> : money(left)}
        </Figure>
        <Figure name={`Worth after R${to}`} short={`Worth R${to}`} dim={dim}>
          {figures && priced ? money(figures.worth) : "–"}
        </Figure>
      </dl>
      <div className="flex flex-wrap items-end gap-x-1.5 gap-y-2 sm:gap-2 wide:gap-3">
        <div role="group" aria-labelledby={viewId} className="order-3 sm:order-none">
          <p id={viewId} className="mb-[3px] text-xs leading-[1.15] font-semibold text-muted">View</p>
          <div data-view-hold={held ? "" : undefined} className="flex">
          {(["ground", "list"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => onView(v)}
                    className={`${SEGMENT} px-2.5! ${segmentState(view === v)}`}>
              {v === "ground" ? "Field" : "List"}
            </button>
          ))}
          </div>
        </div>
        <div role="group" aria-labelledby={settingId}
             className={`order-1 sm:order-none ${priced ? "" : "opacity-50"}`}>
          <p id={settingId} className="mb-[3px] text-xs leading-[1.15] font-semibold text-muted">
            Strategy
          </p>
          <div className="flex">
            {(Object.keys(SETTING_NAMES) as SettingName[]).map((name) => (
              <button key={name} type="button" aria-pressed={state.setting === name} disabled={!priced}
                      onClick={() => act({ type: "setting", name })}
                      className={`${SEGMENT} px-[7px]! sm:px-2.5! whitespace-nowrap disabled:cursor-not-allowed ${
                        segmentState(state.setting === name)}`}>
                {SETTING_NAMES[name]}
              </button>
            ))}
          </div>
        </div>
        <div className="order-2 flex gap-1.5 sm:order-none sm:gap-2">
          <button type="button" aria-label="Undo" title="Undo" disabled={!squad.canUndo}
                  onClick={() => act({ type: "undo" })} className={ICON_ACTION}>
            <UndoIcon />
          </button>
          <button type="button" aria-label="Export CSV" title="Export CSV" disabled={!squad.shown} onClick={onExport}
                  className={ICON_ACTION}>
            <ExportIcon />
          </button>
        </div>
        <div className="order-4 flex gap-1.5 sm:order-none sm:gap-2">
          {/* One width for both names, so nothing beside it moves. */}
          <button type="button" onClick={swap}
                  className={`${ACTION} ${state.team ? "min-w-[8.25rem]" : "min-w-28 sm:min-w-[7.25rem]"}
                    justify-center`}>
            {kept ? "Back to my team" : squad.ours ? "Start empty" : "Use our squad"}
          </button>
          <button type="button" disabled={squad.fresh} className={ACTION}
                  onClick={() => {
                    if (window.confirm(`Start again from our squad? This clears your ${
                      state.team ? "team" : "squad"}, locks and changed numbers. You can undo it.`)) {
                      act({ type: "startAgain" });
                    }
                  }}>
            Start again
          </button>
        </div>
        {build}
      </div>
    </div>
  );
}
