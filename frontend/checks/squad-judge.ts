// The past-season check's verdict, by the rules written in the spec before it was run. Pure.
export type Result = { season: number; strategy: string; points: number };
export type Verdict = {
  money: number; elite: number;                       // the settings to use
  /** Per season: played with the settings the other seasons chose, last season's averages, and ours on points alone. */
  seasons: { season: number; chosen: string; ours: number; naive: number; plain: number; pointsOnly: number }[];
  /** Ours beats last season's averages on average over the seasons, both with each season's held-out choice and with the
   * settings to use: if not, stop before building the page. */
  passed: boolean;
  /** The same against the second baseline, for information. The first also knows nothing of who will play, so this
   * says whether our scores and prices help beyond knowing who plays. */
  beatsPlain: boolean;
};

export const MONEY = [0, 0.5, 1, 2];
export const ELITE_SHARES = [0.25, 1];
export const NAIVE = "naive";
export const PLAIN = "plain";
/** With no money counted there is nothing for the elite share to change. */
export const nameOf = (money: number, elite: number) => (money === 0 ? "m0" : `m${money}-e${elite}`);
export const STRATEGIES = [NAIVE, PLAIN, ...new Set(MONEY.flatMap((m) => ELITE_SHARES.map((e) => nameOf(m, e))))];
const BETTER = 1.01;                                  // a setting must beat the default by this much to replace it

export function judge(results: Result[]): Verdict {
  const seasons = [...new Set(results.map((r) => r.season))].sort();
  const of = (season: number, strategy: string) => {
    const r = results.find((x) => x.season === season && x.strategy === strategy);
    if (!r) throw new Error(`No result for ${season} ${strategy}`);
    return r.points;
  };
  const total = (strategy: string, over: number[]) => over.reduce((t, s) => t + of(s, strategy), 0);
  /** The first of `names` with the most points over `over`; the default is listed first, so it wins a tie. */
  const best = (names: string[], over: number[]) =>
    names.reduce((b, n) => (total(n, over) > total(b, over) ? n : b));
  const options = [nameOf(1, 0.25), ...STRATEGIES.filter((n) => n !== NAIVE && n !== PLAIN && n !== nameOf(1, 0.25))];
  const rows = seasons.map((season) => {
    const chosen = best(options, seasons.filter((s) => s !== season));
    return { season, chosen, ours: of(season, chosen), naive: of(season, NAIVE), plain: of(season, PLAIN),
      pointsOnly: of(season, nameOf(0, 1)) };
  });
  /** The default unless every season's other four choose the same other value and it is at least 1% better overall. */
  const settle = <T,>(values: T[], usual: T, name: (v: T) => string): T => {
    const ordered = [usual, ...values.filter((v) => v !== usual)];
    const picks = seasons.map((season) => {
      const names = ordered.map(name);
      return ordered[names.indexOf(best(names, seasons.filter((s) => s !== season)))];
    });
    const [pick] = picks;
    return picks.every((p) => p === pick) && total(name(pick), seasons) >= BETTER * total(name(usual), seasons)
      ? pick : usual;
  };
  const money = settle(MONEY, 1, (m) => nameOf(m, 0.25));
  const elite = settle(ELITE_SHARES, 0.25, (e) => nameOf(money, e));
  const held = rows.reduce((t, r) => t + r.ours, 0);
  const beats = (baseline: string) =>
    Math.min(held, total(nameOf(money, elite), seasons)) > total(baseline, seasons);
  return { money, elite, seasons: rows, passed: beats(NAIVE), beatsPlain: beats(PLAIN) };
}
