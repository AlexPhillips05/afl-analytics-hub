import psycopg2
import pytest


def test_tips_carry_the_total_and_range_or_null(client, test_url):
    conn = psycopg2.connect(test_url)
    try:
        with conn, conn.cursor() as cur:
            cur.execute("UPDATE predictions SET pred_total = 170.4, margin_spread = 42.8, rain_points = 11.9 WHERE fixture_id = 'F27-1b'")
    finally:
        conn.close()
    games = {g["fixture_id"]: g for g in client.get("/api/tips?season=2027&round=1").json()["games"]}
    assert games["F27-1b"]["pred_total"] == pytest.approx(170.4)
    assert games["F27-1b"]["margin_spread"] == pytest.approx(42.8)
    assert games["F27-1b"]["rain_points"] == pytest.approx(11.9) and games["F27-1a"]["rain_points"] is None
    assert games["F27-1a"]["pred_total"] is None and games["F27-1a"]["margin_spread"] is None
