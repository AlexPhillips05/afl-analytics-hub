"use client";

import { useId, useState } from "react";

import { ChevronIcon } from "@/components/icons";
import { type ImportCandidate, importRankings, type ImportReport, resolveImport } from "@/lib/draft/csv-import";
import type { YourRankings } from "@/lib/draft/types";
import { team } from "@/lib/teams";

const base = "flex h-10 items-center px-3 text-sm font-semibold ring-[1.5px] ring-rule-strong ring-inset "
  + "transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
const button = `${base} hover:bg-ink hover:text-ground`;
// The one step forward: filled ink, as a pressed segment.
const primary = `${base} bg-ink text-ground hover:bg-ground hover:text-ink`;

/**
 * Import your rankings: pick a CSV (read here, never uploaded), see what matched, settle the rows that need a look
 * (same-name players, or a "did you mean" from the season's lists; the first suggestion preselected), then use them.
 */
export function DraftImport({ players, remainingRounds, onDone, onCancel }: {
  players: ImportCandidate[]; remainingRounds: number; onDone: (r: YourRankings) => void; onCancel: () => void;
}) {
  const id = useId();
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<Record<number, string | null>>({});

  async function read(file: File) {
    const result = importRankings(await file.text(), file.name, players, remainingRounds);
    if (!result.ok) {
      setError(result.error);
      setReport(null);
      return;
    }
    setError(null);
    setReport(result.report);
    setChoices(Object.fromEntries(result.report.needsLook.map((n) => [
      n.line, n.kind === "unmatched" ? n.options[0]?.player_id ?? null : null,
    ])));
  }

  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3 border-y-[3px] border-rule-strong py-3">
      <h2 id={`${id}-title`} className="cond text-lg">Your rankings</h2>
      <p className="max-w-[72ch] text-sm leading-6 text-muted">
        A CSV with <code>player</code> and <code>avg</code> (average for the rest of the season) columns are
        required; <code>team</code> (to tell same-name players apart) and <code>games</code> (games left this season)
        are optional. The file stays in this browser.
      </p>
      <label className="flex flex-col gap-1 text-xs font-semibold text-muted">
        Rankings file (CSV)
        {/* The browser's file button, drawn as the site's outlined button. */}
        <input type="file" accept=".csv,text/csv"
               className={"max-w-full text-sm font-normal text-muted file:mr-3 file:h-10 file:cursor-pointer "
                 + "file:border-[1.5px] file:border-rule-strong file:bg-surface file:px-3 file:text-sm file:font-semibold "
                 + "file:text-ink file:transition-colors file:duration-150 hover:file:bg-ink hover:file:text-ground "
                 + "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"}
               onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); }} />
      </label>
      {error ? <p role="alert" className="text-sm">{error}</p> : null}
      {report ? (
        <>
          <p role="status" className="border-t border-rule pt-3 text-sm font-semibold">
            {report.matched} matched · {report.needsLook.length} need a look · {report.skipped.length} skipped
          </p>
          {report.needsLook.length > 0 ? (
            <ul className="flex flex-col">
              {report.needsLook.map((n) => (
                <li key={n.line} className="border-b border-rule py-2 first:border-t">
                  <label className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                    <span className="min-w-[14rem] font-semibold">
                      Row {n.line}: {n.player} <span className="font-normal text-muted">
                        ({n.kind === "ambiguous" ? "two players share this name" : "no exact match"})</span>
                    </span>
                    <span className="relative min-w-0">
                    <select aria-label={`Row ${n.line}: ${n.player}`} value={choices[n.line] ?? ""}
                            onChange={(e) => setChoices({ ...choices, [n.line]: e.target.value || null })}
                            className={"h-10 w-full min-w-0 appearance-none border-[1.5px] border-rule-strong bg-surface "
                              + "pr-9 pl-3 text-sm font-semibold text-ink transition-colors duration-150 hover:bg-ground"}>
                      <option value="">Skip this row</option>
                      {n.options.map((o) => (
                        <option key={o.player_id} value={o.player_id}>{o.name} · {team(o.team).name}</option>
                      ))}
                    </select>
                    <ChevronIcon className="pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2 text-ink" />
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : null}
          {report.skipped.length > 0 ? (
            <details className="text-sm text-muted">
              <summary className="cursor-pointer font-semibold hover:text-ink">Skipped rows</summary>
              <ul className="mt-1 flex flex-col gap-0.5">{report.skipped.map((s) => <li key={s.line}>Row {s.line}: {s.reason}</li>)}</ul>
            </details>
          ) : null}
          <div className="flex gap-2">
            <button type="button" className={primary}
                    onClick={() => onDone(resolveImport(report, choices))}>
              Use these rankings
            </button>
            <button type="button" className={button} onClick={onCancel}>Cancel</button>
          </div>
        </>
      ) : (
        <div><button type="button" className={button} onClick={onCancel}>Cancel</button></div>
      )}
    </section>
  );
}
