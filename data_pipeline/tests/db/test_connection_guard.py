import pytest

from db import connection
from db.connection import check_database_name, connect, database_url, expected_database


def test_check_database_name_passes_on_a_match_and_names_both_on_a_mismatch():
    check_database_name("afl_analytics", "afl_analytics")
    with pytest.raises(RuntimeError, match="'afl_analytics_live'.*'afl_analytics'"):
        check_database_name("afl_analytics_live", "afl_analytics")


def test_expected_database_defaults_to_local_and_follows_the_environment(monkeypatch):
    monkeypatch.delenv("EXPECTED_DATABASE", raising=False)
    monkeypatch.setattr(connection, "load_dotenv", lambda *a, **k: None)   # ignore the PC's .env
    assert expected_database() == "afl_analytics"
    monkeypatch.setenv("EXPECTED_DATABASE", "afl_analytics_live")
    assert expected_database() == "afl_analytics_live"


@pytest.fixture
def test_db_url():
    try:
        return database_url("TEST_DATABASE_URL")
    except RuntimeError:
        pytest.skip("TEST_DATABASE_URL not set")


def test_default_connection_refuses_a_database_with_the_wrong_name(monkeypatch, test_db_url):
    monkeypatch.setenv("DATABASE_URL", test_db_url)            # the test database: name afl_analytics_test
    monkeypatch.setenv("EXPECTED_DATABASE", "afl_analytics")
    with pytest.raises(RuntimeError, match="afl_analytics_test"):
        connect()


def test_default_connection_accepts_the_expected_name(monkeypatch, test_db_url):
    monkeypatch.setenv("DATABASE_URL", test_db_url)
    monkeypatch.setenv("EXPECTED_DATABASE", "afl_analytics_test")
    conn = connect()
    conn.close()


def test_an_explicit_url_skips_the_guard(monkeypatch, test_db_url):
    monkeypatch.setenv("EXPECTED_DATABASE", "afl_analytics")
    conn = connect(test_db_url)                                 # how the test fixtures connect
    conn.close()
