"use client";

import { type Dispatch, type ReactNode, useId, useState } from "react";

import { ChevronIcon, ExportIcon, UndoIcon } from "@/components/icons";
import { ICON_ACTION } from "@/components/segmented";
import type { DraftAction } from "@/lib/draft/state";
import type { DraftNotice } from "@/lib/draft/storage";
import type { DraftState } from "@/lib/draft/types";

const segment = "-ml-[1.5px] flex h-10 items-center border-[1.5px] border-rule-strong px-3 text-sm font-semibold "
  + "first:ml-0 transition-colors duration-150 focus-visible:relative focus-visible:z-[1] disabled:opacity-40";
const segmentState = (on: boolean) => (on ? "bg-ink text-ground" : "bg-surface text-ink hover:bg-ground");
export const DRAFT_ACTION = "flex h-10 items-center px-2 text-sm font-semibold text-muted underline transition-colors "
  + "duration-150 hover:text-ink disabled:no-underline disabled:opacity-40 focus-visible:outline-2 "
  + "focus-visible:outline-offset-2 focus-visible:outline-focus";

const action = DRAFT_ACTION;

function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string; disabled?: boolean }[]; onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-muted">{label}</span>
      <div className="flex">
        {options.map((o) => (
          <button key={o.value} type="button" disabled={o.disabled} aria-pressed={value === o.value}
                  onClick={() => onChange(o.value)} className={`${segment} ${segmentState(value === o.value)}`}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Draft mode's controls, above the board. `extra` holds the rankings file actions (Task 10). */
export function DraftBar({ state, dispatch, notice, takenCount, onExport, extra, hasList }: {
  state: DraftState; dispatch: Dispatch<DraftAction>; notice: DraftNotice; takenCount: number; onExport: () => void;
  extra?: ReactNode;
  /** Whether a saved pre-draft list exists for this season. */
  hasList: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [more, setMore] = useState(false);
  const moreId = useId();
  const { settings } = state;
  const set = (s: Partial<DraftState["settings"]>) => dispatch({ type: "settings", settings: s });
  const picks = state.picks.length;
  // Phones keep one line in view (Rankings, Undo, the Draft settings toggle); the rest folds into the toggle, as the
  // League settings do. From 640px everything is on the bar.
  const folded = more ? "flex" : "hidden";
  return (
    <div className="flex flex-col gap-2">
      {/* Below 1440px My team's heavy rule follows straight after, so the bar's own hairline shows only from 1440px. */}
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3 pb-2.5 sm:gap-x-6 min-[90rem]:border-b min-[90rem]:border-rule">
        <Choice label="Rankings" value={settings.source} onChange={(source) => set({ source })}
                options={[{ value: "model", label: "Model" }, { value: "list", label: "My list", disabled: !hasList },
                          { value: "yours", label: "Imported", disabled: state.rankings === null }]} />
        <div id={moreId} role="group" aria-label="Draft settings"
             className={`${folded} basis-full flex-wrap items-end gap-x-4 gap-y-3 max-sm:order-3 sm:contents`}>
          {extra}
          {settings.source === "yours" ? (
            <Choice label="Missing players" value={settings.missing} onChange={(missing) => set({ missing })}
                    options={[{ value: "fill", label: "Fill from model" }, { value: "leave", label: "Leave out" }]} />
          ) : null}
          <button type="button" aria-pressed={settings.showTaken} onClick={() => set({ showTaken: !settings.showTaken })}
                  className={`${segment} ${segmentState(settings.showTaken)}`}>
            Show taken ({takenCount})
          </button>
        </div>
        <div className="flex items-end gap-1 max-sm:order-2">
          <button type="button" className={ICON_ACTION} aria-label="Undo" title="Undo" disabled={picks === 0}
                  onClick={() => dispatch({ type: "undo" })}><UndoIcon /></button>
          <span className={`${folded} items-end gap-1 sm:flex`}>
            {confirming ? (
              <span className="flex items-center gap-1 text-sm">
                <button type="button" className={action}
                        onClick={() => { dispatch({ type: "clear" }); setConfirming(false); }}>
                  Clear {picks} {picks === 1 ? "pick" : "picks"}
                </button>
                <button type="button" className={action} onClick={() => setConfirming(false)}>Keep</button>
              </span>
            ) : (
              <button type="button" className={action} disabled={picks === 0} onClick={() => setConfirming(true)}>
                Clear draft
              </button>
            )}
            <button type="button" className={ICON_ACTION} aria-label="Export CSV" title="Export CSV" onClick={onExport}><ExportIcon /></button>
          </span>
          <button type="button" aria-expanded={more} aria-controls={moreId} onClick={() => setMore((m) => !m)}
                  className={`flex h-10 items-center gap-2 pl-2 text-sm font-semibold transition-colors duration-150
                    focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:hidden ${
                    more ? "text-ink" : "text-muted hover:text-ink"}`}>
            Draft settings
            <ChevronIcon className={`size-3.5 transition-transform duration-200 motion-reduce:transition-none ${
              more ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>
      {notice === "unavailable" ? (
        <p role="status" className="text-sm text-muted">This browser isn&apos;t saving: marks won&apos;t be saved after you leave.</p>
      ) : notice === "reset" ? (
        <p role="status" className="text-sm text-muted">Your saved draft couldn&apos;t be read, so it starts fresh.</p>
      ) : null}
    </div>
  );
}
