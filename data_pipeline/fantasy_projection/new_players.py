"""New players (five or fewer AFL games before a season): what each should average and the share of his club's games he
should play, from how he was drafted, his age and position, last year's state league or under-18 form, and practice
matches. Fitted at run time on earlier seasons only. Averages are in normal-length points (2020 scaled up). Pure.
Spec: 2027-01-01-fantasy-classic-foundation."""
from dataclasses import dataclass

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from fantasy.load import quarter_factor
from fantasy_projection.level import players_per_club

MAX_GAMES = 5            # AFL games before the season to count as new
FIRST_LISTED = 2013      # games and lists start in 2012, so anyone listed then may have an earlier career we can't see
FIRST_TARGET = 2014
MIN_GAMES = 3            # in a season, for its average to be learned from
LAST_PICK = 90           # no national pick counts as this one
MIN_TRAIN = 50           # rows for a step to be fitted
MAX_BLANK_POSITIONS = 0.05
GROUPS = ("basics", "form", "practice")
AVERAGE_LIMITS, SHARE_LIMITS = (15.0, 110.0), (0.02, 0.95)
U18 = ("U18B", "U18C")
NEXT_LIMITS = (0.4, 1.8)


@dataclass(frozen=True)
class Settings:
    groups: tuple[str, ...] = ("basics",)
    ridge: float = 10.0
    k_average: float = 5.0    # AFL games after which his own games count as much as this model
    k_share: float = 4.0      # club games this season after which selection so far counts as much
    # Log-odds added to a player just picked (new_player_chance); None: not adopted, and older files lack it.
    picked_boost: float | None = None
    picked_higher: bool = False      # the pull instead of the boost where it is higher; older files lack it


@dataclass
class NewPlayerData:
    games: pd.DataFrame       # fantasy.load.games_frame
    lists: pd.DataFrame       # season, team, player_id
    dob: dict
    drafts: pd.DataFrame      # player_id, year, kind (national, rookie, mid_season, pre_season, other), pick
    positions: pd.DataFrame   # season, player_id, afl_position
    form: pd.DataFrame        # competition, season, player_id, games, average (state leagues and under-18s)
    practice: pd.DataFrame    # season, player_id, points, tog (means over that pre-season's practice matches)


@dataclass(frozen=True)
class NewPlayers:
    rows: pd.DataFrame        # index player_id: average, share
    settings: Settings


def _league(games: pd.DataFrame) -> tuple[pd.DataFrame, pd.Series]:
    """(home-and-away games with points against that season's average player, season -> that average)."""
    g = games[games["played"].astype(bool) & ~games["is_final"].astype(bool)]
    points = g["fantasy_points"] / g["season"].map(quarter_factor)
    average = points.groupby(g["season"]).mean()
    return g.assign(over=points - g["season"].map(average)), average


def player_rows(data: NewPlayerData, season: int) -> pd.DataFrame:
    """One row per new player on a list in `season`, from what was known before it, with what he did in it (`n` games,
    `over` the league average, `share` of his club's games; NaN over with no games). A player taken in that year's
    mid-season draft is left out of that season, as is one first listed that season whose only draft entries are from
    that year (national and rookie drafts are held after a season, so a later re-draft changes nothing)."""
    ha, _ = _league(data.games)
    listed = data.lists[data.lists["season"] == season].drop_duplicates("player_id", keep="last")
    r = listed[["player_id", "team"]].reset_index(drop=True)
    before = data.games[(data.games["season"] < season) & data.games["played"].astype(bool)]
    r["career"] = r["player_id"].map(before.groupby("player_id").size()).fillna(0).astype(int)
    r["first"] = r["player_id"].map(data.lists.groupby("player_id")["season"].min())
    entry = data.drafts.assign(mid=data.drafts["kind"] == "mid_season")
    drafted = entry[entry["year"] == season]
    earlier = set(entry.loc[entry["year"] < season, "player_id"])
    mid, joined = set(drafted.loc[drafted["mid"], "player_id"]), set(drafted["player_id"]) - earlier
    r = r[(r["career"] <= MAX_GAMES) & (r["first"] >= FIRST_LISTED) & ~r["player_id"].isin(mid)
          & ~((r["first"] == season) & r["player_id"].isin(joined))].reset_index(drop=True)
    entries = data.drafts[(data.drafts["year"] < season) & (data.drafts["kind"] == "national")]
    pick = r["player_id"].map(entries.groupby("player_id")["pick"].min()).astype(float)
    r["national"], r["pick"] = pick.notna().astype(float), pick.fillna(LAST_PICK).clip(1, LAST_PICK)
    r["years"] = season - r["first"]
    day = pd.Timestamp(season, 3, 15)
    r["age"] = [(day - pd.Timestamp(data.dob[p])).days / 365.25 if pd.notna(data.dob.get(p)) else 20.0
                for p in r["player_id"]]
    past = ha[ha["season"] < season].groupby("player_id")["over"].agg(["sum", "size"]).reindex(r["player_id"])
    r["past"] = (past["sum"] / (past["size"] + 3)).fillna(0).to_numpy()
    spots = data.positions[data.positions["season"] == season].drop_duplicates("player_id").set_index("player_id")
    r["position"] = r["player_id"].map(spots["afl_position"])
    last = data.form[data.form["season"] == season - 1].copy()
    last["under"] = last["competition"].isin(U18)
    weighted = (last["average"] * last["games"]).groupby(last["competition"]).sum()
    middle = weighted / last.groupby("competition")["games"].sum()
    last["over"] = (last["average"] - last["competition"].map(middle)) * last["games"]
    for name, part in (("state", last[~last["under"]]), ("u18", last[last["under"]])):
        s = part.groupby("player_id")[["over", "games"]].sum().reindex(r["player_id"])
        r[f"{name}_games"] = s["games"].fillna(0).to_numpy(float)
        r[f"{name}_over"] = (s["over"] / (s["games"] + 4)).fillna(0).to_numpy(float)
    p = data.practice[data.practice["season"] == season].set_index("player_id")
    seen = r["player_id"].isin(p.index).to_numpy(float)
    r["practice"] = seen
    r["practice_over"] = (r["player_id"].map(p["points"]) - p["points"].mean()).fillna(0).to_numpy(float)
    r["practice_tog"] = (r["player_id"].map(p["tog"]) - 70).fillna(0).to_numpy(float)
    # A club that hasn't played yet says nothing about its players: missed only if a club-mate on the list has a row.
    on_list = data.lists[data.lists["season"] == season]
    club_seen = set(on_list.loc[on_list["player_id"].isin(p.index), "team"])
    r["practice_missed"] = ((~r["player_id"].isin(p.index)) & r["team"].isin(club_seen)).astype(float)
    now = ha[ha["season"] == season]
    did = now.groupby("player_id")["over"].agg(["mean", "size"]).reindex(r["player_id"])
    club = now.groupby("team")["game_key"].nunique()
    r["over"], r["n"] = did["mean"].to_numpy(float), did["size"].fillna(0).to_numpy(float)
    r["share"] = (r["n"] / r["team"].map(club)).clip(upper=1).to_numpy(float)
    return r.assign(season=season)


def _basics(r: pd.DataFrame) -> np.ndarray:
    value, new, age = np.log(LAST_PICK / r["pick"]), (r["years"] == 0).astype(float), (r["age"] - 19).clip(-1, 8)
    return np.column_stack([value, value * new, r["national"], new, r["years"].clip(upper=4), age, (age - 3).clip(0),
                            r["career"], r["career"] == 0, r["past"]]).astype(float)


def _position(r: pd.DataFrame) -> np.ndarray:
    # This step has no level of its own, so every position needs a column; only a blank position is left alone (zeros).
    p = r["position"]
    return np.column_stack([p.isin(["KEY_DEFENDER", "KEY_FORWARD"]), p == "RUCK",
                            p.isin(["MIDFIELDER", "MIDFIELDER_FORWARD"]), p == "MEDIUM_DEFENDER",
                            p == "MEDIUM_FORWARD"]).astype(float)


def _form(r: pd.DataFrame) -> np.ndarray:
    return np.column_stack([r["state_over"], r["state_games"].clip(upper=18), r["u18_over"],
                            r["u18_games"].clip(upper=12)]).astype(float)


def _practice(r: pd.DataFrame) -> np.ndarray:
    return r[["practice", "practice_over", "practice_tog", "practice_missed"]].to_numpy(float)


def _steps(data: NewPlayerData, groups) -> list[tuple]:
    """(columns function, seasons it can be used in). Each step is fitted to what the steps before it left over, on the
    seasons that have its data, so recent sources don't shorten the basics' history."""
    blank = data.positions["afl_position"].isna().groupby(data.positions["season"]).mean()
    steps = [(_basics, None), (_position, set(blank[blank <= MAX_BLANK_POSITIONS].index))]
    if "form" in groups:
        steps.append((_form, {s + 1 for s in data.form["season"].unique()}))
    if "practice" in groups:
        steps.append((_practice, set(data.practice["season"].unique())))
    return steps


def _predict(steps, train: pd.DataFrame, now: pd.DataFrame, target: str, weight, ridge: float) -> np.ndarray:
    left, out = train[target].to_numpy(float).copy(), np.zeros(len(now))
    season = int(now["season"].iloc[0])
    for i, (columns, seasons) in enumerate(steps):
        use = np.ones(len(train), bool) if seasons is None else train["season"].isin(seasons).to_numpy()
        if (seasons is not None and season not in seasons) or use.sum() < MIN_TRAIN:
            continue
        # Only the first step has a level of its own: in the others, no information (zeros) changes nothing.
        model = make_pipeline(StandardScaler(with_mean=i == 0), Ridge(ridge, fit_intercept=i == 0))
        model.fit(columns(train[use]), left[use], ridge__sample_weight=weight[use])
        left[use] -= model.predict(columns(train[use]))
        out += model.predict(columns(now))
    return out


def project(data: NewPlayerData, season: int, settings: Settings = Settings()) -> NewPlayers:
    """Each new player's average and share of games in `season`, from earlier seasons only. Empty without enough of
    them, or without any draft entries."""
    empty = NewPlayers(pd.DataFrame(columns=["average", "share"], dtype=float), settings)
    known = NewPlayerData(data.games[data.games["season"] < season], data.lists[data.lists["season"] <= season],
                          data.dob, data.drafts, data.positions, data.form, data.practice)
    rows = [player_rows(known, s) for s in range(FIRST_TARGET, season) if (known.games["season"] == s).any()]
    train = pd.concat(rows, ignore_index=True) if rows else pd.DataFrame(columns=["share"])
    train, now = train[train["share"].notna()].reset_index(drop=True), player_rows(known, season)
    if data.drafts.empty or len(train) < MIN_TRAIN or now.empty:
        return empty
    steps, played = _steps(known, settings.groups), train[train["n"] >= MIN_GAMES].reset_index(drop=True)
    if len(played) < MIN_TRAIN:
        return empty
    _, average = _league(known.games)
    last = int(average.index.max())
    level = average[last] * players_per_club(last) / players_per_club(season)
    over = _predict(steps, played, now, "over", np.sqrt(played["n"].to_numpy(float)), settings.ridge)
    share = _predict(steps, train, now, "share", np.ones(len(train)), settings.ridge)
    rows = pd.DataFrame({"average": np.clip(level + over, *AVERAGE_LIMITS), "share": np.clip(share, *SHARE_LIMITS)},
                        index=now["player_id"].to_numpy())
    return NewPlayers(rows, settings)


def with_shares(states: pd.DataFrame, new: NewPlayers | None) -> pd.DataFrame:
    """availability.player_states rows with the columns club_chances reads for new players."""
    if new is None or new.rows.empty:
        return states
    boost = getattr(new.settings, "picked_boost", None)
    return states.assign(new_share=states["player_id"].map(new.rows["share"]).astype(float), new_k=new.settings.k_share,
                         new_boost=np.nan if boost is None else float(boost),
                         new_higher=bool(getattr(new.settings, "picked_higher", False)))


def blend_average(now, new, career, k: float) -> np.ndarray:
    """`now` moved towards `new` (NaN: left alone) by k / (k + AFL games so far)."""
    now, new = np.asarray(now, float), np.asarray(new, float)
    w = k / (k + np.asarray(career, float))
    return np.where(np.isfinite(new), now + w * (new - now), now)


def blend_chance(chance, share, club_games, k: float) -> np.ndarray:
    """Chances moved towards `share` (NaN: left alone) on the log-odds scale by k / (k + his club's games this season):
    by then, whether he has been picked says more. Not by his own games: a player never picked would keep his
    pre-season chance all year."""
    p, share = np.clip(np.asarray(chance, float), 1e-6, 1 - 1e-6), np.asarray(share, float)
    w, odds = k / (k + np.asarray(club_games, float)), np.log(p / (1 - p))
    s = np.where(np.isfinite(share), np.clip(share, 1e-6, 1 - 1e-6), p)
    return np.where(np.isfinite(share), 1 / (1 + np.exp(-(odds + w * (np.log(s / (1 - s)) - odds)))),
                    np.asarray(chance, float))


def just_picked(frame: pd.DataFrame) -> np.ndarray:
    """Which rows are of a new player who played his club's last game and has played this season (a last game from last
    season doesn't count)."""
    return (frame["new_share"].notna() & (frame["missed"] == 0) & (frame["season_games"] > 0)).to_numpy(bool)


def new_player_chance(chance, frame: pd.DataFrame) -> np.ndarray:
    """The new-player step on the chances of with_shares() rows: each new player's moved towards his share, except that
    one who has just been picked keeps the model's own, plus new_boost / (games ahead squared x his games this season)
    on the log-odds. Everyone else's are left alone. Part 5 of the spec 2027-01-02-fantasy-in-season-projections.
    With new_higher, his pull towards his share where that is higher (Part 6)."""
    pulled = blend_chance(chance, frame["new_share"], frame["club_played"], frame["new_k"])
    if "new_boost" not in frame or frame["new_boost"].isna().all():         # not adopted
        return pulled
    at = just_picked(frame) & frame["new_boost"].notna().to_numpy()
    own = np.asarray(chance, float)
    add = frame["new_boost"] / (frame["h"] ** 2 * frame["season_games"].clip(lower=1))
    p = np.clip(own, 1e-6, 1 - 1e-6)
    raised = 1 / (1 + (1 - p) / p * np.exp(-add.to_numpy(float)))
    raised = np.where(add == 0, own, raised)
    if "new_higher" in frame:
        raised = np.where(frame["new_higher"].to_numpy(bool), np.maximum(raised, pulled), raised)
    return np.where(at, raised, pulled)


def next_game_multipliers(expected_score, players: pd.DataFrame, k: float, season: int) -> np.ndarray:
    """What to scale each next-game projection by. `players`: one row per projection with `new_average` (NaN: 1) and
    `career_games`. After MAX_GAMES AFL games: 1, as the next-game check scores no later game."""
    e = np.asarray(expected_score, float)
    average = players["new_average"].where(players["career_games"] <= MAX_GAMES).to_numpy(float)
    new = blend_average(e, average * quarter_factor(season), players["career_games"], k)
    return np.clip(np.divide(new, e, out=np.ones_like(e), where=e > 0), *NEXT_LIMITS)


@dataclass(frozen=True)
class NewPlayerBlend:
    """A player adjustment (for_players): `inner`, then a new player's average moved towards this model's."""
    inner: object
    k: float

    def for_players(self, players: pd.DataFrame) -> np.ndarray:
        multiplier = np.asarray(self.inner.for_players(players), float)
        if "new_average" not in players:
            return multiplier
        now = players["proj_avg"].to_numpy(float) * multiplier
        new = blend_average(now, players["new_average"], players["career_games"], self.k)
        return multiplier * np.divide(new, now, out=np.ones_like(now), where=np.isfinite(now) & (now > 0))
