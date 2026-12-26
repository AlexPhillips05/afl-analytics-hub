from datetime import datetime, timezone

from pregame_times import PERTH, calendar_spec, main, pregame_runs, unit_name


def at(day, hour, minute):
    return datetime(2027, 3, day, hour, minute, tzinfo=PERTH)


def test_one_run_per_distinct_start_time_today():
    starts = [at(5, 16, 40), at(5, 16, 40), at(5, 19, 10), at(6, 13, 45)]   # two games at 4:40pm; one tomorrow
    assert pregame_runs(starts, at(5, 6, 0), minutes=50) == [at(5, 15, 50), at(5, 18, 20)]


def test_runs_already_past_are_skipped():
    assert pregame_runs([at(5, 16, 40), at(5, 19, 10)], at(5, 16, 0), minutes=50) == [at(5, 18, 20)]


def test_today_is_the_perth_date_for_utc_start_times():
    start = datetime(2027, 3, 5, 8, 40, tzinfo=timezone.utc)                # 4:40pm 5 March in Perth
    assert pregame_runs([start], at(5, 6, 0), minutes=50) == [at(5, 15, 50)]


def test_no_games_today_means_no_runs():
    assert pregame_runs([], at(5, 6, 0)) == []


def test_unit_name_and_calendar_are_perth_local():
    run = datetime(2027, 3, 5, 7, 50, tzinfo=timezone.utc)
    assert unit_name(run) == "btp-pregame-20270305-1550"
    assert calendar_spec(run) == "2027-03-05 15:50:00 Australia/Perth"


def test_main_prints_a_line_per_run_for_fake_starts(capsys):
    main(["--fake-starts", "2027-03-05T16:40:00+08:00,2027-03-05T19:10"], now=at(5, 6, 0))   # naive = Perth
    out = capsys.readouterr().out.splitlines()
    assert out == [
        "PREGAME\tbtp-pregame-20270305-1550\t2027-03-05 15:50:00 Australia/Perth",
        "PREGAME\tbtp-pregame-20270305-1820\t2027-03-05 18:20:00 Australia/Perth",
        "2 pre-game run(s) today",
    ]
