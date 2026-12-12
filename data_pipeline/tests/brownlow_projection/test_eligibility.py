import pandas as pd
import pytest

from brownlow_projection.eligibility import INELIGIBLE, Ineligible, blocked, resolve

APPS = pd.DataFrame({
    "season": [2027, 2027, 2027, 2027],
    "team": ["Collingwood", "Collingwood", "Collingwood", "Carlton"],
    "player_id": ["CD_1", "CD_1", "CD_2", "CD_3"],
    "given_name": ["Nick", "Nick", "Josh", "Josh"],
    "surname": ["Daicos", "Daicos", "Daicos", "Dunkley"],
})


def test_resolve_maps_each_entry_to_one_player():
    entries = [Ineligible(2027, "Nick Daicos", "Collingwood", 17, "1 match, rough conduct, R17")]
    assert resolve(entries, APPS) == {2027: {"CD_1": 17}}


def test_resolve_lists_every_entry_it_cannot_match():
    entries = [Ineligible(2027, "Nick Daicos", "Carlton", 3, "wrong club"),
               Ineligible(2026, "Nick Daicos", "Collingwood", 3, "no games that season")]
    with pytest.raises(ValueError) as err:
        resolve(entries, APPS)
    assert "Carlton" in str(err.value) and "2026" in str(err.value)


def test_entries_are_well_formed():
    for e in INELIGIBLE:
        assert 2012 <= e.season and e.name.strip() and e.club.strip() and e.reason.strip() and 0 <= e.from_round <= 30


def test_blocked_applies_from_the_suspension_round():
    resolved = {"CD_1": 17, "CD_2": 24}
    assert blocked(resolved, 16) == set()
    assert blocked(resolved, 17) == {"CD_1"}
    assert blocked(resolved, 24) == {"CD_1", "CD_2"}
    assert blocked({}, 24) == set()
