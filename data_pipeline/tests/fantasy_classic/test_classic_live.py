import numpy as np
import pandas as pd
import pytest

from fantasy_classic import live
from fantasy_classic.real import Real
from fantasy_projection.season import SeasonInputs


class Conn:
    rolled_back = False

    def rollback(self):
        self.rolled_back = True


@pytest.fixture
def stored(monkeypatch):
    """What replace_projection was given; the price round and prices come from `stored.state`."""
    class Stored:
        state, calls = (7, {"a": 500_000}), []
    Stored.calls = []
    monkeypatch.setattr(live, "SHOW_BREAKEVENS", True)
    monkeypatch.setattr(live, "SHOW_PRICES", True)
    monkeypatch.setattr(live, "read_prices", lambda conn, season: Stored.state)
    monkeypatch.setattr(live, "read_all_prices", lambda conn, season: {})
    monkeypatch.setattr(live, "compare", lambda *a: Real(10_000.0, 300.0, 900.0, 4))
    monkeypatch.setattr(live, "replace_projection", lambda *a: Stored.calls.append(a) or len(a[3]))
    return Stored


def run(after_round=6, remaining=1, extra=()):
    rounds = pd.DataFrame([("a", 7, "F7", 0.0), *extra], columns=["player_id", "round_number", "game_key", "slot"])
    empty = np.zeros((1, 2))
    inputs = SeasonInputs(2027, after_round, remaining, pd.DataFrame({"player_id": ["a"]}), empty, empty, empty, rounds)
    games = pd.DataFrame(columns=["player_id", "season", "round_number", "is_final", "date", "fantasy_points"])
    conn = Conn()
    return live.project_classic(conn, inputs, {"plays": np.ones((2, 1, 2), bool), "scores": np.full((2, 1, 2), 60.0)},
                                games), conn


def test_prices_for_the_next_round_are_projected(stored):
    line, _ = run()
    assert "1 players priced from round 7" in line and "left out" not in line and len(stored.calls) == 1
    assert "1 earlier games still to come were left out" in run(extra=[("a", 3, "F3", 1.0)])[0]


@pytest.mark.parametrize("round_", [6, 8])
def test_prices_for_any_other_round_are_not(stored, round_):
    stored.state = (round_, {"a": 500_000})
    assert f"prices are for round {round_}, not 7" in run()[0] and not stored.calls


@pytest.mark.parametrize("state, remaining, said", [((None, {}), 1, "no prices"), ((7, {"a": 1}), 0, "no games left"),
                                                    ((7, {"z": 1}), 1, "none of the priced players")])
def test_nothing_to_do_says_so(stored, state, remaining, said):
    stored.state = state
    assert said in run(remaining=remaining)[0] and not stored.calls


def test_an_error_is_reported_and_the_run_carries_on(stored, monkeypatch, capsys):
    def fail(*args):
        raise ValueError("odd prices")
    monkeypatch.setattr(live, "project_prices", fail)
    line, conn = run()
    assert "not projected" in line and conn.rolled_back and "odd prices" in capsys.readouterr().err


def test_prices_the_formula_misses_are_stored_as_prices_only(stored, monkeypatch, capsys):
    monkeypatch.setattr(live, "compare", lambda *a: Real(10_000.0, 2_500.0, 900.0, 4))
    assert "prices only" in run()[0] and "$2,500 out" in capsys.readouterr().err
    assert [len(x) for x in stored.calls[0][3:5]] == [0, 0]


def test_breakevens_use_the_last_rounds_real_magic_number(stored, monkeypatch):
    monkeypatch.setattr(live, "compare", lambda *a: Real(8_000.0, 300.0, 900.0, 4))
    assert "real one 8,000" in run()[0]
    values = stored.calls[0][3]
    assert values["priced_at"].tolist() == [62.5] and values["breakeven"].iloc[0] == pytest.approx(62.5)


def test_magic_numbers_are_stored_only_with_prices(stored, monkeypatch):
    run()
    assert list(stored.calls[0][5]) == [7]
    monkeypatch.setattr(live, "compare", lambda *a: Real(10_000.0, 2_500.0, 900.0, 4))
    run()
    assert stored.calls[1][5] == {}
