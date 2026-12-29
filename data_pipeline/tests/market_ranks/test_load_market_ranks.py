from contextlib import nullcontext
from datetime import date

import pandas as pd
import pytest

import load_market_ranks

FILE = "1\nBailey Smith\nGE · MID · 26yo\n2\nNobody Atall\nCA · DEF · 20yo\n"


@pytest.fixture
def loader(monkeypatch, tmp_path):
    """main() on a two-player KeepPod file, with the database stood in for: (run, what was written)."""
    written = []
    path = tmp_path / "list.txt"
    path.write_text(FILE, encoding="utf-8")
    monkeypatch.setattr(load_market_ranks, "connect", lambda: None)
    monkeypatch.setattr(load_market_ranks, "closing", nullcontext)
    monkeypatch.setattr(load_market_ranks, "replace_market_ranks", lambda conn, *args: written.append(args) or len(args[-1]))

    def run(*listed):
        lists = pd.DataFrame([(2027, "Geelong", *p) for p in listed],
                             columns=["season", "team", "player_id", "given_name", "surname"])
        monkeypatch.setattr(load_market_ranks, "read_named_lists", lambda conn: lists)
        return load_market_ranks.main(["--season", "2027", "--source", "keeppod", "--as-of", "2026-12-29", str(path)])
    return run, written


def test_too_few_matches_writes_nothing_and_names_the_missing(loader, capsys):
    run, written = loader
    assert run(("p1", "Bailey", "Smith")) == 1                  # 1 of 2
    assert written == [] and "not matched: 2 Nobody Atall (CA)" in capsys.readouterr().out


def test_a_matched_file_is_written_for_its_season_source_and_date(loader):
    run, written = loader
    assert run(("p1", "Bailey", "Smith"), ("p2", "Nobody", "Atall")) == 0
    ((season, source, as_of, ranks),) = written
    assert (season, source, as_of) == (2027, "keeppod", date(2026, 12, 29))
    assert ranks.values.tolist() == [["p1", 1], ["p2", 2]]
