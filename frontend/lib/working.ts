// The working behind a tip, reproduced from the stored inputs (data_pipeline/elo/engine.py). Pure: no React.
import type { Game } from "@/lib/api";

export type Working = {
  // Whole Elo points, as printed. Every printed sum is built from the printed parts, so the arithmetic on screen
  // always adds up; the win chance from the rounded gap can differ from the stored one by a fraction of a point.
  homeElo: number;
  homeVai: number;
  awayElo: number;
  awayVai: number;
  homeStrength: number; // homeElo + homeVai
  awayStrength: number;
  gap: number; // homeStrength - awayStrength
  homeWinProb: number; // 1 / (1 + 10^(-gap / 400)) from the printed gap
};

/** Elo + venue adjustment for each side, the gap between them, and the win chance that gap implies. */
export function working(game: Pick<Game, "home_elo" | "away_elo" | "home_vai" | "away_vai">): Working {
  const homeElo = Math.round(game.home_elo);
  const homeVai = Math.round(game.home_vai);
  const awayElo = Math.round(game.away_elo);
  const awayVai = Math.round(game.away_vai);
  const homeStrength = homeElo + homeVai;
  const awayStrength = awayElo + awayVai;
  const gap = homeStrength - awayStrength;
  return {
    homeElo, homeVai, awayElo, awayVai, homeStrength, awayStrength, gap,
    homeWinProb: 1 / (1 + 10 ** (-gap / 400)),
  };
}

/** Elo points as a whole number with a true minus sign: 1638.78 -> "1639", -4.1 -> "−4"; signed adds "+". */
export function eloPoints(value: number, signed = false): string {
  const n = Math.round(value);
  const sign = n < 0 ? "−" : signed && n > 0 ? "+" : "";
  return `${sign}${Math.abs(n)}`;
}

const ROUND_MARKS: Record<string, string> = {
  "Opening Round": "OR",
  "Wildcard Finals": "WC",
  "Qualifying & Elimination Finals": "F1",
  "Semi Finals": "SF",
  "Preliminary Finals": "PF",
  "Grand Final": "GF",
};

/** The short mark for a round: "Round 1" -> "R1", "Grand Final" -> "GF"; unknown names use their initials. */
export function roundMark(roundName: string): string {
  const numbered = /^Round (\d+)$/.exec(roundName);
  if (numbered) return `R${numbered[1]}`;
  return (
    ROUND_MARKS[roundName] ??
    roundName
      .split(/\s+/)
      .map((word) => word.replace(/[^A-Za-z0-9]/g, "").slice(0, /^\d+$/.test(word) ? undefined : 1))
      .join("")
      .toUpperCase()
  );
}
