"""How good are the premiership chances? Replays 2010-2026 (not 2016 or 2020) and scores the real premier's chance.

At every round of every season the ladder simulation plays on through the finals from Stage A Elo frozen at that point
(no lineups: they start in 2022). Nothing is fitted, so there is no gate and this is not a holdout look. Compared with:
- equal chances for every club;
- ladder place: how often the club in each place at that stage of a season went on to win the flag, in the other seasons
  (before a season: last season's final place).
There are only 15 premiers, so this can show a broken model but not prove a good one.

Usage (from the repo root, data_pipeline venv active; about a minute):
    python data_pipeline/check_finals_chances.py
"""
import json
import math
import sys
from collections import defaultdict
from contextlib import closing
from datetime import date
from pathlib import Path

from calibrate_ladder import stage_a_margin
from db.connection import connect
from db.matches import read_matches
from elo.tuned import STAGE_A_CONFIG
from ladder.backtest import final_places, mean_totals
from ladder.finals_state import finals_points
from ladder.standings import Game, standings
from seed_ladder_backtest import backtest_runs, finals_run

REPORT_PATH = Path(__file__).resolve().parent / "data" / "finals_chances_report.json"
SEASONS = [s for s in range(2010, 2027) if s not in (2016, 2020)]
STAGES = ("pre-season", "rounds 0-6", "rounds 7-12", "rounds 13-18", "rounds 19+", "final ladder")
BANDS = (0.0, 0.02, 0.05, 0.1, 0.2, 0.3, 1.01)


def stage(after_round: int) -> str:
    return STAGES[0] if after_round < 0 else STAGES[1 + sum(after_round > cut for cut in (6, 12, 18))]


def place_shares(rows: list[dict], stage_name: str, season: int, clubs: int) -> list[float]:
    """Flag share of each place at the stage over the other seasons (each season counts once), plus one season's worth
    of equal chances so that no place has none."""
    shares = [1 / clubs] * clubs
    for s in {r["season"] for r in rows} - {season}:
        points = [r for r in rows if r["season"] == s and r["stage"] == stage_name]
        for r in points:
            shares[min(r["place"], clubs - 1)] += 1 / len(points)
    total = sum(shares)
    return [v / total for v in shares]


def bands(pairs: list[tuple[float, bool]]) -> list[dict]:
    out = []
    for lo, hi in zip(BANDS, BANDS[1:]):
        inside = [(p, won) for p, won in pairs if lo <= p < hi]
        if inside:
            out.append({"from": lo, "to": min(hi, 1.0), "club_rounds": len(inside),
                        "predicted": sum(p for p, _ in inside) / len(inside),
                        "came_true": sum(won for _, won in inside) / len(inside)})
    return out


def main() -> int:
    with closing(connect()) as conn:
        matches = read_matches(conn)
    margin, totals = stage_a_margin(matches), mean_totals(matches)
    by_season = defaultdict(list)
    for m in matches:
        by_season[m.season].append(m)
    last = {s: by_season[s][-1] for s in SEASONS}
    premier = {s: m.home_team if m.home_score > m.away_score else m.away_team for s, m in last.items()}

    points = [(s, r, stage(r), d, chances)
              for s, r, d, _, chances in backtest_runs(matches, margin, SEASONS, simulations=4000, finals=True)]
    points += [(p.season, p.after_round, STAGES[-1], p.as_of, finals_run(p, [], totals[p.season - 1], margin.elo_coef,
                                                                         simulations=4000)[3])
               for p in finals_points(matches, STAGE_A_CONFIG, set(SEASONS)) if p.week == 0]
    rows, flag, grand_final = [], [], []
    for season, after_round, name, as_of, chances in points:
        finalists = {last[season].home_team, last[season].away_team}
        teams = [c.team for c in chances]
        if as_of is None:
            before = final_places(by_season[season - 1])
            place = before.get(premier[season], len(teams) - 1)
        else:
            done = [m for m in by_season[season] if not m.is_final and m.date <= as_of]
            place = [x.team for x in standings([Game(m.home_team, m.away_team, m.home_score, m.away_score) for m in done], teams)].index(premier[season])
        chance = next(c.premier for c in chances if c.team == premier[season])
        rows.append({"season": season, "after_round": after_round, "stage": name, "clubs": len(teams), "place": place,
                     "chance": chance, "rank": 1 + sum(c.premier > chance for c in chances)})
        flag += [(c.premier, c.team == premier[season]) for c in chances]
        grand_final += [(c.grand_final, c.team in finalists) for c in chances]

    report = {"date": date.today().isoformat(), "seasons": SEASONS, "stages": {}, "flag_bands": bands(flag),
              "grand_final_bands": bands(grand_final)}
    print(f"Log loss of the real premier, {len(SEASONS)} seasons (each season counts once; lower is better)")
    for name in STAGES:
        losses = defaultdict(list)
        for season in SEASONS:
            here = [r for r in rows if r["season"] == season and r["stage"] == name]
            shares = place_shares(rows, name, season, here[0]["clubs"])
            n = len(here)
            losses["model"].append(sum(-math.log(max(r["chance"], 1 / 8000)) for r in here) / n)
            losses["place"].append(sum(-math.log(shares[min(r["place"], len(shares) - 1)]) for r in here) / n)
            losses["equal"].append(sum(math.log(r["clubs"]) for r in here) / n)
            losses["chance"].append(sum(r["chance"] for r in here) / n)
            losses["favourite"].append(sum(r["rank"] == 1 for r in here) / n)
        mean = {k: sum(v) / len(v) for k, v in losses.items()}
        diffs = [a - b for a, b in zip(losses["model"], losses["place"])]
        d = sum(diffs) / len(diffs)
        mean["model_minus_place"] = d
        mean["se"] = math.sqrt(sum((x - d) ** 2 for x in diffs) / (len(diffs) - 1) / len(diffs))
        report["stages"][name] = mean
        print(f"  {name:13} model {mean['model']:.2f}, ladder place {mean['place']:.2f}, equal {mean['equal']:.2f} "
              f"(model - place {d:+.2f}, SE {mean['se']:.2f}); premier's mean chance {mean['chance']:.0%}, "
              f"favourite {mean['favourite']:.0%}")
    for title, table in (("Flag", report["flag_bands"]), ("Grand Final", report["grand_final_bands"])):
        print(f"{title} chances by band:")
        for b in table:
            print(f"  {b['from']:.0%}-{b['to']:.0%}: {b['club_rounds']} club-rounds, predicted {b['predicted']:.1%}, "
                  f"came true {b['came_true']:.1%}")
    report["final_ladder"] = [r for r in rows if r["stage"] == STAGES[-1]]
    REPORT_PATH.write_text(json.dumps(report, indent=2))
    print(f"Report: {REPORT_PATH}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
