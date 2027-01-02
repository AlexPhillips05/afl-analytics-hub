import pandas as pd

from fantasy_classic.start_prices import match_prices, price_list

PAGE = """<table><tr><th>Player</th><th>Club</th><th>Position</th><th>2023<br>Average</th><th>Priced<br>at</th>
<th>2024<br>Price</th></tr>
<tr><td>Tim English</td><td>WBD</td><td>RUCK</td><td>118.7</td><td>119</td><td>$1,071,000</td></tr>
<tr><td><b>Nick&nbsp;Daicos</b></td><td>COL</td><td>MID</td><td>114</td><td>114</td><td>1029000</td></tr>
<tr><td>No Price</td><td>COL</td><td>MID</td><td></td><td></td><td></td></tr></table>"""


def test_the_price_column_is_read_not_what_he_is_priced_at():
    rows = price_list(PAGE)
    assert rows["player_name"].tolist() == ["Tim English", "Nick Daicos"]
    assert rows["price"].tolist() == [1_071_000, 1_029_000] and rows["club"].tolist() == ["WBD", "COL"]


def test_matched_by_name_and_club_and_the_rest_listed():
    season_list = pd.DataFrame([("p1", "Footscray", "Tim", "English"), ("p2", "Collingwood", "Nick", "Daicos")],
                               columns=["player_id", "team", "given_name", "surname"])
    extra = pd.DataFrame([("Not Listed", "COL", "MID", 230_000)], columns=["player_name", "club", "positions", "price"])
    found, lost = match_prices(pd.concat([price_list(PAGE), extra]), season_list)
    assert found == {"p1": 1_071_000, "p2": 1_029_000} and lost == ["Not Listed"]
