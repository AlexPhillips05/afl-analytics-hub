"use client";

import type { MouseEvent } from "react";

import { FastForwardIcon, LeaveIcon, PauseIcon, PlayIcon, SoundIcon, UndoIcon } from "@/components/icons";
import Link from "@/components/link";
import { bandButton, bandIcon } from "@/components/mock/buttons";
import { ThemeSwitcher } from "@/components/theme-switcher";
import { teamName } from "@/lib/mock/csv";
import { canUndo, isUsersPick, onClock } from "@/lib/mock/engine";
import { pickLabel, roundOf } from "@/lib/mock/order";
import { isFinished, type MockDraft, type MockSetup, roundsOf } from "@/lib/mock/types";

const NUMBERS = [
  { id: "round", face: "2.8", label: "Number picks by round" }, { id: "overall", face: "#18", label: "Number picks overall" },
] as const;
const SPEED_LABELS = { slow: "slow", normal: "normal", fast: "fast" } as const;

/** Setup opened this tab and is still there: close it, back to setup. Otherwise (a phone, setup's tab closed) the
 * link goes to setup in this tab. */
function leave(e: MouseEvent) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || !window.opener || window.opener.closed) return;
  e.preventDefault();
  window.close();
}

/** The strip across the top of the room: where the draft is, whose pick, the clock and the controls. */
export function RoomBand({ draft, setup, paused, readOnly, secondsLeft, starting, onPause, onSkip, onUndo, onSetup, onSound }: {
  draft: MockDraft; setup: MockSetup; paused: boolean; readOnly: boolean; secondsLeft: number | null;
  /** A new draft, its siren still going: nobody can pick yet. */
  starting: boolean;
  onPause: () => void; onSkip: () => void; onUndo: () => void; onSetup: (next: MockSetup) => void; onSound: () => void;
}) {
  const over = isFinished(draft), first = isUsersPick(draft), yours = first && !starting;
  const sound = setup.sound !== false;
  const teams = draft.league.leagueSize;
  const number = pickLabel(draft.picks.length, teams, setup.numbers);
  const select = "h-9 bg-band px-1.5 text-[0.8125rem] font-semibold sm:px-2 sm:text-sm text-band-ink ring-[1.5px] ring-band-muted ring-inset";
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-band px-4 py-2 text-band-ink">
      <h1 className="cond hidden text-lg sm:block">Mock draft · {draft.season}</h1>
      {/* The user's turn is the one block on the band: chalk, as nothing else here is. */}
      <p className={`cond flex h-9 items-center text-xl leading-none ${yours ? "bg-band-ink px-3 text-band" : ""}`}>
        {over ? "Draft complete" : starting ? "Starting" : yours ? "Your pick" : `${teamName(onClock(draft), draft)} is picking`}
      </p>
      {secondsLeft !== null ? (
        <span role="timer" aria-label="Seconds left" className="cond text-2xl leading-none tabular-nums">{secondsLeft}</span>
      ) : null}
      {over ? null : (
        <p className="text-sm text-band-muted">
          Pick {number}, round {roundOf(draft.picks.length, teams) + 1} of {roundsOf(draft.league)}
        </p>
      )}
      {/* Said once, when the user's turn comes: the computer picks would talk over everything. */}
      <span role="status" className="sr-only">{yours ? `Your pick, number ${number}` : ""}</span>
      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 lg:ml-auto">
        {over ? null : <>
          <button type="button" className={bandIcon} disabled={readOnly} aria-label={paused ? "Resume" : "Pause"}
                  title={paused ? "Resume" : "Pause"} onClick={onPause}>{paused ? <PlayIcon /> : <PauseIcon />}</button>
          <button type="button" className={bandIcon} disabled={readOnly || first} aria-label="Skip to my pick"
                  title="Skip to my pick" onClick={onSkip}><FastForwardIcon /></button>
        </>}
        <button type="button" className={bandIcon} disabled={readOnly || !canUndo(draft)} aria-label="Undo my pick"
                title="Undo my pick" onClick={onUndo}><UndoIcon /></button>
        <Link href="/fantasy/mock-draft" className={bandIcon} aria-label="Leave draft" title="Leave draft"
              onClick={leave}><LeaveIcon /></Link>
        {over ? <Link href="/fantasy/mock-draft" className={bandButton}>New setup</Link> : (
          /* On phones the colour switch joins the icons and this takes the line below. */
          <select aria-label="How fast the computer teams pick" className={`${select} max-sm:order-1 max-sm:grow`} value={setup.speed}
                  onChange={(e) => onSetup({ ...setup, speed: e.target.value as MockSetup["speed"] })}>
            {Object.entries(SPEED_LABELS).map(([id, label]) => <option key={id} value={id}>Computer picks: {label}</option>)}
          </select>
        )}
        <button type="button" className={bandIcon} aria-label={sound ? "Turn sound off" : "Turn sound on"}
                title={sound ? "Turn sound off" : "Turn sound on"} onClick={onSound}><SoundIcon on={sound} /></button>
        <div role="group" aria-label="Pick numbers" className="flex max-sm:order-1">
          {NUMBERS.map(({ id, face, label }) => (
            <button key={id} type="button" aria-pressed={(setup.numbers ?? "round") === id} aria-label={label} title={label}
                    onClick={() => onSetup({ ...setup, numbers: id })}
                    className="h-9 w-10 text-sm font-semibold text-band-muted tabular-nums transition-colors duration-150 hover:text-band-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-band-ink aria-pressed:text-band-ink aria-pressed:ring-[1.5px] aria-pressed:ring-band-ink aria-pressed:ring-inset">{face}</button>
          ))}
        </div>
        <ThemeSwitcher />
      </div>
    </header>
  );
}
