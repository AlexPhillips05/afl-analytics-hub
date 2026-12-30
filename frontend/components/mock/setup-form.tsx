"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { button, solid } from "@/components/mock/buttons";
import { Select } from "@/components/round-picker";
import { SEGMENT, segmentState } from "@/components/segmented";
import { FANTASY_LIMITS } from "@/lib/fantasy";
import { readList } from "@/lib/list/storage";
import { pickLabel, roundOf } from "@/lib/mock/order";
import { loadSiren, unlock } from "@/lib/mock/sound";
import { newDraft, orderOptions, type StartRow } from "@/lib/mock/start";
import { browserStore, claim, deleteMock, readMock, readSetup, writeMock, writeSetup } from "@/lib/mock/storage";
import {
  isFinished, type MockDraft, type MockLeague, type MockOrder, type MockSetup, type MockTimer, type StartSort, TIMERS, totalPicks,
} from "@/lib/mock/types";

const LEAGUE: { key: keyof typeof FANTASY_LIMITS; label: string }[] = [
  { key: "leagueSize", label: "Teams" }, { key: "def", label: "DEF" }, { key: "mid", label: "MID" },
  { key: "ruc", label: "RUC" }, { key: "fwd", label: "FWD" }, { key: "flex", label: "FLEX" }, { key: "bench", label: "INT" },
];
const choices = (key: keyof typeof FANTASY_LIMITS) => {
  const { min, max, step } = FANTASY_LIMITS[key];
  return Array.from({ length: (max - min) / step + 1 }, (_, i) => min + i * step);
};

/** Open the draft room: a new tab, or this one on phones (and when the browser blocks the tab). */
function openRoom(router: ReturnType<typeof useRouter>) {
  const phone = window.matchMedia("(max-width: 767px) and (pointer: coarse)").matches;
  if (phone || window.open("/draft-room", "_blank") === null) router.push("/draft-room");
}

function Segments<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: readonly { id: T; label: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-muted">{label}</span>
      <span className="flex">
        {options.map((o) => (
          <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}
                  className={`${SEGMENT} ${segmentState(value === o.id)}`}>{o.label}</button>
        ))}
      </span>
    </div>
  );
}

/** Setting up a mock draft: the league, the draft's options, and the saved draft to resume or review. */
export function MockSetupForm({ season, rows }: { season: number; rows: StartRow[] }) {
  const router = useRouter();
  const [setup, setSetup] = useState<MockSetup | null>(null);
  const [saved, setSaved] = useState<MockDraft | null>(null);
  const [hasList, setHasList] = useState(false);
  const [asking, setAsking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSetup(readSetup()); // eslint-disable-line react-hooks/set-state-in-effect -- localStorage exists only after mount
    const look = () => {
      setSaved(readMock(season));                      // the room, in its own tab, moves the draft on
      setHasList(readList(season).list !== null);
    };
    look();
    setFailed(browserStore() === null);
    window.addEventListener("storage", look);
    window.addEventListener("focus", look);
    return () => {
      window.removeEventListener("storage", look);
      window.removeEventListener("focus", look);
    };
  }, [season]);

  if (setup === null) return <p className="text-sm text-muted">Loading your settings…</p>;

  const change = (next: Partial<MockSetup>) => {
    const merged = { ...setup, ...next };
    if (merged.position !== "random" && merged.position > merged.league.leagueSize) merged.position = "random";
    setSetup(merged);
    writeSetup(merged);
  };
  const league = (next: Partial<MockLeague>) => change({ league: { ...setup.league, ...next } });
  const options = orderOptions(rows);
  const needed = totalPicks(setup.league);
  const problem = failed ? "This browser won't let the site save anything, so the draft can't be passed to the draft room."
    : needed === 0 ? "Give each team at least one player to draft."
      : needed > rows.length ? `This league drafts ${needed} players, but only ${rows.length} are listed.` : null;
  const unfinished = saved !== null && !isFinished(saved);

  function start() {
    // The seed only has to differ between drafts; everything random in the draft then follows from it.
    const draft = newDraft({ season, rows, setup: setup!, seed: Math.floor(Math.random() * 2 ** 31), now: new Date() });
    if (!writeMock(draft)) return setFailed(true);
    claim("setup");   // a room still open on the old draft stops
    setSaved(draft);
    setAsking(false);
    setDeleting(false);
    if (setup!.sound !== false) {                 // the siren sounds as the room opens: have it ready
      void loadSiren();
      void unlock().catch(() => {});
    }
    openRoom(router);
  }
  function remove() {
    claim("setup");   // a room still open on it stops, so it can't save the draft again
    if (!deleteMock(season)) return setFailed(true);
    setSaved(null);
    setAsking(false);
    setDeleting(false);
  }

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      {saved !== null ? (
        <section aria-label="Your saved draft" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t-[3px] border-rule-strong pt-3">
          <p className="text-sm">
            {unfinished
              ? <>You have a draft under way: pick {pickLabel(saved.picks.length, saved.league.leagueSize, setup.numbers)}, round {roundOf(saved.picks.length, saved.league.leagueSize) + 1}.</>
              : <>Your last mock draft is finished.</>}
          </p>
          {deleting ? (
            <div role="group" aria-label="Delete your draft?" className="flex flex-wrap items-center gap-3">
              <p className="text-sm">Delete it for good?</p>
              <button type="button" className={solid} onClick={remove}>Delete it</button>
              <button type="button" className={button} onClick={() => setDeleting(false)}>Cancel</button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} onClick={() => openRoom(router)}>{unfinished ? "Resume draft" : "View results"}</button>
              <button type="button" className={button} onClick={() => setDeleting(true)}>Delete draft</button>
            </div>
          )}
        </section>
      ) : null}

      <section aria-labelledby="mock-league" className="flex flex-col gap-3">
        <h2 id="mock-league" className="cond border-t-[3px] border-rule-strong pt-2 text-xl">League</h2>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-7">
          {LEAGUE.map(({ key, label }) => (
            <Select key={key} label={label} value={setup.league[key]} onChange={(v) => league({ [key]: Number(v) })}>
              {choices(key).map((n) => <option key={n} value={n}>{n}</option>)}
            </Select>
          ))}
        </div>
        <Segments label="VORP counts" value={setup.league.basis} onChange={(basis) => league({ basis })}
                  options={[{ id: "round", label: "Per round" }, { id: "game", label: "Per game played" }]} />
      </section>

      <section aria-labelledby="mock-draft" className="flex flex-col gap-3">
        <h2 id="mock-draft" className="cond border-t-[3px] border-rule-strong pt-2 text-xl">Draft</h2>
        <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4">
          <Select label="Your position" value={setup.position}
                  onChange={(v) => change({ position: v === "random" ? "random" : Number(v) })}>
            <option value="random">Random</option>
            {Array.from({ length: setup.league.leagueSize }, (_, i) => <option key={i} value={i + 1}>{`Pick ${i + 1}`}</option>)}
          </Select>
          <Select label="Computer teams draft by" value={options.some((o) => o.id === setup.order) ? setup.order : "market"}
                  onChange={(v) => change({ order: v as MockOrder })}>
            {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </Select>
          <Select label="Your clock" value={setup.timer} onChange={(v) => change({ timer: Number(v) as MockTimer })}>
            {TIMERS.map((t) => <option key={t} value={t}>{t === 0 ? "No clock" : `${t} seconds`}</option>)}
          </Select>
          <Select label="Sort players by" value={setup.sort === "list" && !hasList ? "market" : setup.sort ?? "market"}
                  onChange={(v) => change({ sort: v as StartSort })}>
            <option value="market">Market order</option>
            <option value="list" disabled={!hasList}>{hasList ? "Pre-draft list" : "Pre-draft list (none saved)"}</option>
            <option value="avg">Projected average</option>
            <option value="vorp">VORP</option>
          </Select>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <Segments label="Speed of computer picks" value={setup.speed} onChange={(speed) => change({ speed })}
                    options={[{ id: "slow", label: "Slow" }, { id: "normal", label: "Normal" }, { id: "fast", label: "Fast" }]} />
          <Segments label="Layout" value={setup.layout} onChange={(layout) => change({ layout })}
                    options={[{ id: "side", label: "Side by side" }, { id: "top", label: "Board on top" }]} />
        </div>
      </section>

      <div className="flex flex-col items-start gap-2">
        {asking ? (
          <div role="group" aria-label="Replace your draft?" className="flex flex-wrap items-center gap-3">
            <p className="text-sm">Starting again replaces the draft you have under way.</p>
            <button type="button" className={solid} onClick={start}>Replace it</button>
            <button type="button" className={button} onClick={() => setAsking(false)}>Keep it</button>
          </div>
        ) : (
          <button type="button" className={solid} disabled={problem !== null}
                  onClick={() => (unfinished ? setAsking(true) : start())}>Start draft</button>
        )}
        {problem ? <p role="status" className="text-sm text-muted">{problem}</p> : null}
      </div>
    </div>
  );
}
