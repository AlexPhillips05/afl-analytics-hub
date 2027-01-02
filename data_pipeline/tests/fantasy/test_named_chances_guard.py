import project_fantasy


class Conn:
    rolled_back = False

    def rollback(self):
        self.rolled_back = True


def test_team_sheet_chances_that_cant_be_stored_dont_stop_the_run(monkeypatch, capsys):
    def missing(conn, chances):
        raise RuntimeError('relation "fantasy_named_chances" does not exist')
    monkeypatch.setattr(project_fantasy, "named_chances", lambda roster, lineups: None)
    monkeypatch.setattr(project_fantasy, "write_named_chances", missing)
    conn = Conn()
    project_fantasy._store_named_chances(conn, None, None)
    assert conn.rolled_back
    assert "team sheet chances weren't stored" in capsys.readouterr().err
