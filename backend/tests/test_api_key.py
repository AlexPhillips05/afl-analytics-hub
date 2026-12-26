import pytest


@pytest.fixture
def keyed(client, monkeypatch):
    monkeypatch.setenv("API_KEY", "s3cret")
    return client


def test_without_a_configured_key_every_request_is_served(client, monkeypatch):
    monkeypatch.delenv("API_KEY", raising=False)
    assert client.get("/api/seasons").status_code == 200


def test_a_missing_or_wrong_key_is_forbidden(keyed):
    assert keyed.get("/api/seasons").status_code == 403
    assert keyed.get("/api/seasons", headers={"X-API-Key": "nope"}).status_code == 403
    assert keyed.get("/api/seasons").json() == {"detail": "Forbidden"}


def test_the_right_key_is_served(keyed):
    assert keyed.get("/api/seasons", headers={"X-API-Key": "s3cret"}).status_code == 200


def test_health_needs_no_key(keyed):
    assert keyed.get("/health").json() == {"status": "ok", "database": "ok"}


def test_no_cors_headers_are_sent(client, monkeypatch):
    # Only the website's server calls the API; browsers never do, so no CORS allowance.
    monkeypatch.delenv("API_KEY", raising=False)
    response = client.get("/api/seasons", headers={"Origin": "http://localhost:3000"})
    assert "access-control-allow-origin" not in response.headers
