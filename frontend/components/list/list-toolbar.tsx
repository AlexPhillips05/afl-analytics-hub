"use client";

import Link from "@/components/link";
import { type KeyboardEvent as ReactKeyboardEvent, useCallback, useEffect, useId, useRef, useState } from "react";

import { FantasySettings } from "@/components/fantasy-settings";
import { ChevronIcon, ExportIcon, ImportIcon, UndoIcon } from "@/components/icons";
import { PlayerSearch } from "@/components/player-search";
import { Select } from "@/components/round-picker";
import { ICON_ACTION, SEGMENT, segmentState } from "@/components/segmented";
import { ADP_PLATFORMS, type AdpPlatform, DEFAULT_ADP_PLATFORM, isAdpPlatform } from "@/lib/adp";
import type { FantasyPlayerRow } from "@/lib/api";
import { type FantasyParams, listHref, POSITIONS } from "@/lib/fantasy";
import { LIST_SOURCES, SOURCE_LABELS, sourceAvailable } from "@/lib/list/seed";
import type { ListSource } from "@/lib/list/types";

const PLATFORM_KEY = "btp-fantasy-adp-platform";
const ACTION = "flex h-10 items-center px-2 text-sm font-semibold text-muted underline transition-colors duration-150 "
  + "hover:text-ink disabled:no-underline disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 "
  + "focus-visible:outline-focus";

/** The ADP platform shown in the list's ADP column (and later draft mode's), kept in this browser. */
export function useAdpPlatform(): [AdpPlatform, (p: AdpPlatform) => void] {
  const [platform, setPlatform] = useState<AdpPlatform>(DEFAULT_ADP_PLATFORM);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(PLATFORM_KEY);
      if (isAdpPlatform(saved)) setPlatform(saved); // eslint-disable-line react-hooks/set-state-in-effect -- localStorage exists only after mount
    } catch { /* not saving */ }
  }, []);
  const set = (p: AdpPlatform) => {
    setPlatform(p);
    try { window.localStorage.setItem(PLATFORM_KEY, p); } catch { /* not saving */ }
  };
  return [platform, set];
}

/** How many players the list draws: null = all. Fewer rows make the first grab of a drag quick. */
export type ShowLimit = number | null;
export const SHOW_LIMITS = [200, 300, 400, 500, 600, 700] as const;
export const DEFAULT_SHOW_LIMIT = 200;
const SHOW_KEY = "btp-fantasy-list-show";

/** The smallest "Show" choice that draws rank `rank` (all past the largest). */
export const nextLimit = (rank: number): ShowLimit => SHOW_LIMITS.find((n) => n >= rank) ?? null;

/** The list's "Show" choice, kept in this browser. */
export function useShowLimit(): [ShowLimit, (l: ShowLimit) => void] {
  const [limit, setLimit] = useState<ShowLimit>(DEFAULT_SHOW_LIMIT);
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SHOW_KEY);
      if (saved === "all") setLimit(null); // eslint-disable-line react-hooks/set-state-in-effect -- localStorage exists only after mount
      else if (SHOW_LIMITS.includes(Number(saved) as (typeof SHOW_LIMITS)[number])) setLimit(Number(saved));
    } catch { /* not saving */ }
  }, []);
  const set = useCallback((l: ShowLimit) => {
    setLimit(l);
    try { window.localStorage.setItem(SHOW_KEY, l === null ? "all" : String(l)); } catch { /* not saving */ }
  }, []);
  return [limit, set];
}

const BYES_KEY = "btp-fantasy-list-byes";

/** Whether the list shows each player's bye, kept in this browser. */
export function useShowByes(): [boolean, (on: boolean) => void] {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem(BYES_KEY) === "1") setShown(true); // eslint-disable-line react-hooks/set-state-in-effect -- localStorage exists only after mount
    } catch { /* not saving */ }
  }, []);
  const set = (on: boolean) => {
    setShown(on);
    try { window.localStorage.setItem(BYES_KEY, on ? "1" : "0"); } catch { /* not saving */ }
  };
  return [shown, set];
}

function StartFrom({ rows, lastSeason, onPick }: {
  rows: FantasyPlayerRow[]; lastSeason: number; onPick: (s: ListSource) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const items = () => Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
  const close = (refocus: boolean) => { setOpen(false); if (refocus) button.current?.focus(); };
  useEffect(() => {
    if (!open) return;
    // Opening moves focus to the first item (the menu button pattern); disabled items stay reachable, as ARIA allows.
    menu.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const go = (i: number) => { e.preventDefault(); list[(i + list.length) % list.length]?.focus(); };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(list.length - 1);
    else if (e.key === "Escape") { e.preventDefault(); close(true); }
    else if (e.key === "Tab") setOpen(false);
  };
  return (
    <div ref={box} className="relative">
      <button type="button" ref={button} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
              onClick={() => setOpen((o) => !o)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); }
                if (e.key === "Escape" && open) { e.preventDefault(); close(true); }
              }}
              className={`${ACTION} gap-1.5 aria-expanded:text-ink`}>
        Start from <ChevronIcon className={`size-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? (
        <div ref={menu} id={menuId} role="menu" aria-label="Start from" onKeyDown={onMenuKey}
             className="absolute top-full left-0 z-10 mt-1 flex min-w-[13rem] flex-col border-[1.5px] border-ink bg-surface py-1">
          {LIST_SOURCES.map((s) => {
            const ok = sourceAvailable(rows, s);
            return (
              <button key={s} type="button" role="menuitem" tabIndex={-1} aria-disabled={ok ? undefined : "true"}
                      title={ok ? undefined : s === "market" ? "No market rank right now" : "No ADP for this season yet"}
                      onClick={() => { if (!ok) return; close(true); onPick(s); }}
                      className={`flex h-10 items-center px-3 text-left text-sm font-semibold transition-colors duration-150
                        focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${
                        ok ? "text-ink hover:bg-ground focus:bg-ground" : "cursor-not-allowed text-muted"}`}>
                {SOURCE_LABELS[s](lastSeason)}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Position filter, search, the ADP platform, "Start from", Undo and Export CSV, then the league settings: one strip,
 * as the Rankings settings strip. Phones fold Show, the ADP platform and Start from into the settings disclosure ("List
 * settings"), so the first rows reach the first screen; Position and Search stay out.
 */
export function ListToolbar({ params, rows, lastSeason, canUndo, platform, onPlatform, onUndo, onReseed, onExport, onImport,
  limit, onLimit, players, byes, onByes }: {
  params: FantasyParams; rows: FantasyPlayerRow[]; lastSeason: number; canUndo: boolean; platform: AdpPlatform;
  onPlatform: (p: AdpPlatform) => void; onUndo: () => void; onReseed: (s: ListSource) => void; onExport: () => void;
  /** A CSV chosen to replace the list (the list's own export, or any file with a player column). */
  onImport: (file: File) => void;
  /** Players drawn (null = all), and how many the view holds. */
  limit: ShowLimit; onLimit: (l: ShowLimit) => void; players: number;
  /** Whether rows show byes; undefined when there are none to show. */
  byes?: boolean; onByes: (on: boolean) => void;
}) {
  const positionId = useId(), byesId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  // Phones: the folded controls follow the disclosure button (flex order), and show only while it is open.
  const folded = `max-sm:order-1 ${open ? "" : "max-sm:hidden"}`;
  return (
    <div className="flex flex-wrap items-end gap-x-4 gap-y-3 border-y border-rule py-2.5 sm:gap-x-6">
      <div role="group" aria-labelledby={positionId} className="flex flex-col gap-1">
        <span id={positionId} className="text-xs font-semibold text-muted">Position</span>
        <div className="flex">
          {POSITIONS.map((position) => (
            <Link key={position} href={listHref(params, { position })} scroll={false}
                  aria-current={params.position === position ? "true" : undefined}
                  className={`${SEGMENT} min-w-11 justify-center ${segmentState(params.position === position)}`}>
              {position === "ALL" ? "All" : position}
            </Link>
          ))}
        </div>
      </div>
      <PlayerSearch q={params.q} hrefFor={(q) => listHref(params, { q })} className="w-full sm:w-48" />
      <div className={`w-[9.5rem] ${folded}`}>
        <Select label="Show" value={limit ?? "all"} onChange={(v) => onLimit(v === "all" ? null : Number(v))}>
          {SHOW_LIMITS.map((n) => <option key={n} value={n}>Top {n}</option>)}
          <option value="all">All ({players})</option>
        </Select>
      </div>
      {byes === undefined ? null : (
        <div role="group" aria-labelledby={byesId} className={`flex flex-col gap-1 ${folded}`}>
          <span id={byesId} className="text-xs font-semibold text-muted">Byes</span>
          <div className="flex">
            {[false, true].map((on) => (
              <button key={String(on)} type="button" aria-pressed={byes === on} onClick={() => onByes(on)}
                      className={`${SEGMENT} min-w-11 justify-center ${segmentState(byes === on)}`}>{on ? "On" : "Off"}</button>
            ))}
          </div>
        </div>
      )}
      <div className={`w-[11.5rem] ${folded}`}>
        <Select label="ADP" value={platform} onChange={(v) => { if (isAdpPlatform(v)) onPlatform(v); }}>
          {ADP_PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>
      </div>
      {/* One group of actions from 640px; on phones Start from folds away and Undo, Export CSV stay. */}
      <div className="contents sm:-ml-2 sm:flex sm:items-end sm:gap-1">
        <div className={folded}><StartFrom rows={rows} lastSeason={lastSeason} onPick={onReseed} /></div>
        <div className="flex items-end gap-2 sm:ml-2">
          <button type="button" className={ICON_ACTION} aria-label="Undo" title="Undo" disabled={!canUndo} onClick={onUndo}><UndoIcon /></button>
          <button type="button" className={ICON_ACTION} aria-label="Import CSV" title="Import CSV"
                  onClick={() => fileInput.current?.click()}><ImportIcon /></button>
          <input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" aria-hidden="true" tabIndex={-1}
                 onChange={(e) => {
                   const file = e.target.files?.[0];
                   e.target.value = ""; // the same file can be chosen again
                   if (file) onImport(file);
                 }} />
          <button type="button" className={ICON_ACTION} aria-label="Export CSV" title="Export CSV" onClick={onExport}><ExportIcon /></button>
        </div>
      </div>
      <FantasySettings params={params} leagueOnly label="List settings" open={open} onOpenChange={setOpen}
                       panelClassName="max-sm:order-1" />
    </div>
  );
}
