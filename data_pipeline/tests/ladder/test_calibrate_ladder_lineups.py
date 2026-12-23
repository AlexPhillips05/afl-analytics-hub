from datetime import date

from calibrate_ladder_lineups import fantasy_after_round
from ladder.backtest import Checkpoint


def test_fantasy_after_round_maps_pre_season_to_minus_one():
    cp = Checkpoint(season=2026, after_round=None, played=[], remaining=[], teams=[], ratings={})
    assert fantasy_after_round(cp) == -1
    assert fantasy_after_round(Checkpoint(season=2026, after_round=0, played=[], remaining=[], teams=[], ratings={},
                                          as_of=date(2026, 3, 8))) == 0
