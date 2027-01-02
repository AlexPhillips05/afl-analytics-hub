from datetime import datetime, timedelta, timezone

import psycopg2
import pytest

from app.classic import is_old
from tests.test_fantasy_api import fantasy_client  # noqa: F401  (fixture)

CLASSIC = """
INSERT INTO fantasy_classic_prices (season, round, player_id, price, status, owned_by, fetched_at) VALUES
  (2027, 1, 'p1', 1100000, NULL, 0.731, '2027-03-15 10:00+00'),
  (2027, 2, 'p1', 1112000, 'playing', 0.731, '2027-03-22 10:00+00'),
  (2027, 2, 'p2', 900000, 'injured', 0.222, '2027-03-22 10:00+00');
INSERT INTO fantasy_classic_values (season, after_round, player_id, price, priced_at, breakeven) VALUES
  (2027, 1, 'p1', 1112000, 105.0, 97.4);
INSERT INTO fantasy_classic_price_projections (season, after_round, player_id, round, price, price_p10, price_p90)
VALUES
  (2027, 1, 'p1', 2, 1115000, 1100000, 1130000), (2027, 1, 'p1', 3, 1118000, 1090000, 1150000),
  (2027, 1, 'p1', 4, 1120400, 1080000, 1160000);
"""


@pytest.fixture
def classic_client(fantasy_client, test_url):  # noqa: F811
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute(CLASSIC)
    finally:
        conn.close()
    return fantasy_client


def test_prices_projections_and_value(classic_client):
    body = classic_client.get("/api/fantasy/classic").json()
    assert (body["season"], body["round"], body["price_round"]) == (2027, 1, 2)
    assert body["ahead"] == [4]                                    # Round 7 isn't projected, so only three rounds on
    p = {x["player_id"]: x for x in body["players"]}
    one = p["p1"]
    assert one["price"] == 1_112_000 and one["last_change"] == 12_000 and one["breakeven"] == 97.4
    assert one["avg"] == 108.0 and one["value"] == pytest.approx(3.0) and one["positions"] == ["MID", "FWD"]
    assert one["ahead"] == [{"price": 1_120_400, "change": 8_400, "low": 1_080_000, "high": 1_160_000}]
    # Priced but with no projection after Round 1: his price alone, at the club whose list he is on.
    assert p["p2"]["team"] == "Geelong" and p["p2"]["avg"] is None and p["p2"]["ahead"] == [None]
    assert p["p2"]["last_change"] is None and p["p2"]["value"] is None


def after(client, test_url, *statements):
    """The board once `statements` have run."""
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            for sql in statements:
                cur.execute(sql)
    finally:
        conn.close()
    return client.get("/api/fantasy/classic").json()


def test_no_values_rows_still_serves_the_board(classic_client, test_url):
    """The pipeline drops breakevens when real prices disagree with its formula: prices and averages still show."""
    body = after(classic_client, test_url, "DELETE FROM fantasy_classic_values",
                 "DELETE FROM fantasy_classic_price_projections")
    assert body["ahead"] == []
    one = {x["player_id"]: x for x in body["players"]}["p1"]
    assert (one["priced_at"], one["breakeven"], one["value"], one["ahead"]) == (None, None, None, [])
    assert one["price"] == 1_112_000 and one["avg"] == 108.0


NEWER = ("INSERT INTO fantasy_classic_prices (season, round, player_id, price, fetched_at) "
         "VALUES (2027, 3, 'p1', {price}, now())")


@pytest.mark.parametrize("price", [1_200_000, 1_112_000])
def test_projections_from_an_earlier_rounds_prices_are_not_shown(classic_client, test_url, price):
    body = after(classic_client, test_url, NEWER.format(price=price))         # Round 3's prices, projected from 2's
    [one] = body["players"]
    assert body["price_round"] == 3 and body["ahead"] == [] and one["price"] == price
    assert (one["priced_at"], one["breakeven"], one["value"]) == (None, None, None) and one["avg"] == 108.0


def test_a_breakeven_for_another_price_is_not_shown(classic_client, test_url):
    body = after(classic_client, test_url, "UPDATE fantasy_classic_values SET price = 1100000")
    assert {x["breakeven"] for x in body["players"]} == {None}


def test_three_and_six_rounds_on(classic_client, test_url):
    body = after(classic_client, test_url, "INSERT INTO fantasy_classic_price_projections (season, after_round, "
                 "player_id, round, price, price_p10, price_p90) VALUES (2027, 1, 'p1', 7, 1130000, 1000000, 1200000)")
    assert body["ahead"] == [4, 7]
    assert {x["player_id"]: x for x in body["players"]}["p1"]["ahead"][1]["change"] == 18_000


def test_old_prices_are_flagged(classic_client, test_url):
    fresh = after(classic_client, test_url, "UPDATE fantasy_classic_prices SET fetched_at = now()")
    assert fresh["old"] is False
    # The file still downloads but has stopped at Round 1's prices.
    assert after(classic_client, test_url, "DELETE FROM fantasy_classic_prices WHERE round = 2")["old"] is True


def test_ownership_is_served_and_status_is_not(classic_client):
    players = classic_client.get("/api/fantasy/classic").json()["players"]
    assert {p["player_id"]: p["owned"] for p in players}["p1"] == 0.731
    for player in classic_client.get("/api/fantasy/classic").json()["players"]:
        assert set(player) == {"player_id", "name", "team", "positions", "price", "last_change", "priced_at", "avg",
                               "value", "games", "breakeven", "owned", "ahead"}
    assert "0.731" not in classic_client.get("/api/fantasy/players?season=2027").text


def test_no_prices_is_a_404(fantasy_client):  # noqa: F811
    assert fantasy_client.get("/api/fantasy/classic").status_code == 404


def test_prices_are_old_once_they_miss_a_round_in_season_only():
    now = datetime(2027, 5, 1, tzinfo=timezone.utc)
    days = lambda n: now - timedelta(days=n)                                  # noqa: E731
    assert is_old(days(11), 4, 3, 20, now) and not is_old(days(9), 4, 3, 20, now)
    assert is_old(days(0), 3, 3, 20, now)
    assert not is_old(days(60), 1, -1, 24, now) and not is_old(days(60), 24, 24, 0, now)
