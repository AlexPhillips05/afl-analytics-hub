from app.market import market_order


def test_our_average_alone_with_no_sources():
    assert market_order({"a": 90.0, "b": 110.0, "c": None}, {}) == {"b": 1, "a": 2, "c": 3}
    assert market_order({"a": 90.0, "b": 110.0}, {"source2": {}}) == {"b": 1, "a": 2}
    assert market_order({}, {}) == {}


def test_the_outside_lists_lead_and_ours_nudges():
    # ours a1 b2 c3; both sources c1 b2 a3: they win.
    both = {"source2": {"c": 1, "b": 2, "a": 3}, "source1": {"c": 1, "b": 2, "a": 3}}
    assert market_order({"a": 3.0, "b": 2.0, "c": 1.0}, both) == {"c": 1, "b": 2, "a": 3}
    # The sources can't split a and b (1.5 each): ours does.
    split = {"source2": {"a": 1, "b": 2, "c": 3}, "source1": {"b": 1, "a": 2, "c": 3}}
    assert market_order({"a": 1.0, "b": 2.0, "c": 0.5}, split) == {"b": 1, "a": 2, "c": 3}


def test_our_rank_is_left_out_when_it_is_far_from_the_outside_lists():
    players = [f"p{i:03}" for i in range(1, 201)]
    source = {"source2": {p: i for i, p in enumerate(players, start=1)}}
    # Ours agrees except on p090, which it puts last (200): he stays 90th, where a 20% say would give about 111th.
    averages = {p: 300.0 - i for i, p in enumerate(players)} | {"p090": 1.0}
    assert market_order(averages, source)["p090"] == 90
    # A small disagreement still counts: ours has p090 100th -> he slips a little.
    near = {p: 300.0 - i for i, p in enumerate(players)} | {"p090": 300.0 - 99.5}
    assert 90 < market_order(near, source)["p090"] < 95


def test_a_player_left_out_counts_one_past_the_sources_last_rank():
    # The source ranks only d (30): the others count as 31, in our order.
    assert market_order({"a": 4.0, "b": 3.0, "c": 2.0, "d": 1.0}, {"source1": {"d": 30}}) == {"d": 1, "a": 2, "b": 3, "c": 4}
