import pandas as pd

from fantasy_classic.file import last_seasons, position_differences, price_rows

AT = pd.Timestamp("2027-01-01", tz="UTC")
RAW = pd.DataFrame([
    (2027, 1, "Errol", "Gulden", "MID,FWD", "playing", 1, 1_100_000, 0.4, AT),
    (2027, 1, "Errol", "Gulden", "MID,FWD", "playing", 2, 1_110_000, 0.5, AT),
    (2027, 9, "Not", "Listed", "DEF", "injured", 2, 230_000, None, AT),
], columns=["season", "fantasy_id", "given_name", "surname", "positions", "status", "round", "price", "owned_by",
            "fetched_at"])


def test_rows_match_players_by_id_and_list_the_rest():
    rows, unmatched = price_rows(RAW, {"CD_I1"})
    assert rows[["player_id", "round", "price"]].values.tolist() == [["CD_I1", 1, 1_100_000], ["CD_I1", 2, 1_110_000]]
    assert unmatched == ["Not Listed"]


def test_position_differences_ignore_order():
    assert position_differences(RAW, {"CD_I1": ["FWD", "MID"]}) == []
    assert position_differences(RAW, {"CD_I1": ["MID"]}) == ["Errol Gulden: ours MID, AFL Fantasy's MID/FWD"]


def test_a_file_past_round_one_before_the_season_starts_is_last_seasons():
    file = pd.DataFrame({"round": [1, 25]})
    assert last_seasons(file, False) and not last_seasons(file, True)
    assert not last_seasons(file.iloc[:1], False)
