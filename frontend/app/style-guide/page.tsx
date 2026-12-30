import type { Metadata } from "next";

import { ClubSwatch } from "@/components/club-swatch";
import { GameRow } from "@/components/game-row";
import { Notice } from "@/components/notice";
import { RecordBar } from "@/components/record-bar";
import { TeamFields } from "@/components/team-fields";
import type { Accuracy } from "@/lib/api";
import { readableTextOn } from "@/lib/color";
import { BACKTEST_2026, CORRECT, DRAW, LOCKED, PROVISIONAL, UPCOMING, WRONG } from "@/lib/samples";
import { team, TEAMS } from "@/lib/teams";

export const metadata: Metadata = { title: "Style guide", robots: { index: false } };

const SWATCHES = [
  ["ground", "bg-ground"],
  ["surface", "bg-surface"],
  ["ink", "bg-ink"],
  ["muted", "bg-muted"],
  ["rule", "bg-rule"],
  ["band", "bg-band"],
  ["marker (model's voice only)", "bg-marker"],
] as const;

const TYPE_SCALE = [
  ["cond · 96px · round mark", "cond text-[6rem] leading-[0.78]"],
  ["cond · 56px · page title", "cond text-[3.5rem] leading-none"],
  ["cond · 32px · round heading", "cond text-[2rem] leading-none"],
  ["cond · 26px · club codes, tip marker", "cond text-[1.625rem] leading-none"],
  ["16px · reading (About)", "text-base"],
  ["14px · UI body", "text-sm"],
  ["13px · row meta, tip detail", "text-[0.8125rem]"],
  ["12px · labels and captions (minimum)", "text-xs text-muted"],
] as const;

const GAME_STATES = [UPCOMING, PROVISIONAL, LOCKED, CORRECT, WRONG, DRAW];

// A short synthetic run of rounds so the record strip has something to show (the sample season omits rounds).
const WITH_ROUNDS: Accuracy = {
  ...BACKTEST_2026,
  rounds: [6, 7, 5, 8, 6, 4, 7, 9, 6, 5, 7, 8].map((correct, i) => ({
    round_number: i + 1,
    round_name: `Round ${i + 1}`,
    games: 9,
    tips_correct: correct,
    tip_accuracy: correct / 9,
    market: null,
    bits_per_game: null,
    mae: null,
  })),
};

function Heading({ children }: { children: React.ReactNode }) {
  return <h3 className="cond border-t-[3px] border-rule-strong pt-2 text-lg">{children}</h3>;
}

function Panel({ mode }: { mode: "light" | "dark" }) {
  return (
    <div className={`${mode} flex flex-col gap-10 bg-ground px-4 py-8 text-ink sm:px-8 lg:px-12`}>
      <h2 className="cond text-[2rem] leading-none">{mode}</h2>

      <section className="flex flex-col gap-3">
        <Heading>Colour tokens</Heading>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {SWATCHES.map(([name, swatch]) => (
            <div key={name} className="flex flex-col gap-1.5 text-xs">
              <span className={`h-12 ring-1 ring-rule ${swatch}`} />
              {name}
            </div>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <Heading>Club colours</Heading>
        <div className="grid grid-cols-3 gap-1 sm:grid-cols-6 lg:grid-cols-9">
          {Object.values(TEAMS).map((t) => (
            <span
              key={t.code}
              className="cond flex h-12 items-center px-3 text-[1.625rem] shadow-[inset_0_0_0_1px_var(--field-edge)]"
              style={{ background: t.colour, color: readableTextOn(t.colour) }}
            >
              {t.code}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {Object.values(TEAMS).map((t) => <ClubSwatch key={t.code} club={t} />)}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {Object.values(TEAMS).map((t) => <ClubSwatch key={t.code} club={t} small />)}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <Heading>Type</Heading>
        <div className="flex flex-col gap-3">
          {TYPE_SCALE.map(([label, className]) => (
            <p key={label} className={className}>
              {label}
            </p>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <Heading>The seam: 50%, 62%, 85%, 15%</Heading>
        {[0.5, 0.62, 0.85, 0.15].map((p) => (
          <TeamFields key={p} home={team("Sydney")} away={team("Geelong")} homeWinProb={p} />
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <Heading>Clash colours (away wears its second colour) and a 96% game (code steps outside)</Heading>
        {(
          [
            ["Carlton", "Melbourne", 0.55],
            ["Sydney", "St Kilda", 0.6],
            ["North Melbourne", "West Coast", 0.45],
            ["Geelong", "Adelaide", 0.5],
            ["Gold Coast", "West Coast", 0.96],
          ] as const
        ).map(([h, a, p]) => (
          <TeamFields key={h + a} home={team(h)} away={team(a)} homeWinProb={p} />
        ))}
      </section>

      <section className="flex flex-col gap-3">
        <Heading>Game rows: upcoming, provisional, locked, correct, wrong, draw</Heading>
        <div className="border-b">
          {GAME_STATES.map((g, i) => (
            <GameRow key={g.fixture_id + i} game={g} row={i} />
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <Heading>Notice</Heading>
        <Notice title="No tips for that round">That round has no tips yet, or doesn&apos;t exist.</Notice>
      </section>
    </div>
  );
}

export default function StyleGuidePage() {
  return (
    <main className="flex flex-col">
      <div className="mx-auto w-full max-w-[90rem] px-4 pt-8 pb-6 sm:px-8 lg:px-12">
        <h1 className="cond text-[3.5rem] leading-none">Style guide</h1>
        <p className="mt-2 max-w-[68ch] text-muted">
          Every token and component state, in light and dark. Rules in <code>frontend/DESIGN.md</code>. Game rows use
          real games; the record strip uses a synthetic half-season (12 of 24 rounds played).
        </p>
      </div>
      {/* 12 of 24 rounds played: the rest of the season shows as faint slots. */}
      <RecordBar
        accuracy={WITH_ROUNDS}
        schedule={Array.from({ length: 24 }, (_, i) => ({ round_number: i + 1, round_name: `Round ${i + 1}` }))}
      />
      <Panel mode="light" />
      <Panel mode="dark" />
    </main>
  );
}
