from __future__ import annotations

import io
import zipfile

import numpy as np
import pytest

from hazard_ext.engine.curves import CurveError, parse_curve_file
from hazard_ext.engine.params import DEFAULTS, Params, clean_overrides, load_params, merge_params
from hazard_ext.engine.parse import ParseError, RecoveryData, parse_zip

from .conftest import load_zip


def _zip_bytes(files: dict[str, str]) -> io.BytesIO:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, text in files.items():
            zf.writestr(name, text)
    buf.seek(0)
    return buf


RUNOFF = "EventType,CohortDate,Bucket,ExposureAmount,AccountCount\n"


# ------------------------------------------------------------------- parsing
@pytest.mark.parametrize("name", ["11", "44"])
def test_zip_profile(name):
    data = load_zip(name)
    prof = data.profile()
    assert data.category == name
    assert prof["event_types"][0] == "Lifetime"
    assert prof["structure_ok"] is True and prof["structure_problem"] == ""
    assert prof["rate_in_file"] == data.meta["Parameters"]["InterestRate"]
    assert prof["opening_exposure"] > 0 and prof["cohort_count"] > 0
    assert prof["cohort_first"] < prof["cohort_last"] <= prof["report_month_data"]


def test_bad_runoff_files():
    with pytest.raises(ParseError, match="CohortDate"):
        parse_zip(_zip_bytes({"runoff_triangle.csv": RUNOFF + "Lifetime,soon,0,10,1\n"}))
    with pytest.raises(ParseError, match="Bucket"):
        parse_zip(_zip_bytes({"runoff_triangle.csv": RUNOFF + "Lifetime,2020-01-31,-1,10,1\n"}))
    with pytest.raises(ParseError, match="missing column"):
        parse_zip(_zip_bytes({"runoff_triangle.csv": "EventType,CohortDate\nLifetime,2020-01-31\n"}))


def test_structure_problem_is_shown_on_the_profile():
    data = parse_zip(_zip_bytes({"runoff_triangle.csv": RUNOFF + "Lifetime,2020-01-31,0,10,1\nLifetime,2020-01-31,2,5,1\n"}))
    assert data.profile()["structure_ok"] is False and "skips a month" in data.profile()["structure_problem"]


def test_round_trip_through_bytes(zip44):
    back = RecoveryData.from_bytes(zip44.to_bytes())
    assert back.category == "44" and back.event_types == zip44.event_types and back.meta == zip44.meta
    for ev in zip44.event_types:
        np.testing.assert_array_equal(back.runoff[ev].X, zip44.runoff[ev].X)
        np.testing.assert_array_equal(back.runoff[ev].obs, zip44.runoff[ev].obs)


def test_triangle_layout(zip44):
    from hazard_ext.engine.core import compute
    res = compute(zip44, Params())
    assert res.R.shape == (res.n + 1, res.n + 1)
    assert np.all(np.tril(res.R, -1) == 0) and np.all(np.tril(res.E, -1) == 0)   # b < ts is empty
    assert res.E[1, 1] == pytest.approx(4017646153.76, rel=1e-12)
    assert res.R[1, 1] == pytest.approx(0.0094923237040946233, rel=1e-12)


def test_missing_runoff_file():
    with pytest.raises(ParseError, match="runoff_triangle.csv"):
        parse_zip(_zip_bytes({"debug.json": "{}"}))


def test_not_a_zip():
    with pytest.raises(ParseError, match="valid zip"):
        parse_zip(io.BytesIO(b"this is not a zip"))


def test_unknown_event_type(zip44):
    with pytest.raises(ParseError, match="Nope"):
        zip44.block("Nope")


# ---------------------------------------------------------------- parameters
def test_defaults_match_the_workbook():
    p = Params()
    assert (p.max_bucket, p.target_ts, p.min_exposure, p.window, p.fit_start, p.shape) == (420, 300, 100_000_000, 12, 24, "logn")
    assert p.rate is None and p.vintage_years is None and p.report_date is None and p.event_type is None
    assert (p.cred_pct, p.ramp) == (0.10, 12)


def test_per_zip_change_wins_over_scenario():
    p = merge_params({"shape": "exp", "window": 6}, {"window": 18})
    assert (p.shape, p.window) == ("exp", 18)
    assert p.fit_start == DEFAULTS["fit_start"]


def test_per_zip_change_can_blank_a_scenario_value():
    assert merge_params({"rate": 0.2}, {"rate": None}).rate is None


def test_unknown_or_invalid_change_is_rejected():
    with pytest.raises(ValueError, match="Unknown"):
        clean_overrides({"windw": 3})
    with pytest.raises(ValueError):
        merge_params({}, {"shape": "power"})
    with pytest.raises(ValueError, match="target_ts"):
        merge_params({"max_bucket": 240}, {"target_ts": 300})


def test_retired_parameters_are_dropped_when_stored_data_loads():
    old = {"method": 2, "fit_solver": "ols", "lambda_override": 0.02, "horizon": 12, "window": 9}
    p = load_params(old)
    assert p.window == 9 and p.shape == DEFAULTS["shape"]


@pytest.mark.parametrize("text,ok", [("2025-12", "2025-12"), ("2025-12-31", "2025-12"), (" ", None)])
def test_report_date_is_a_month(text, ok):
    assert Params(report_date=text).report_date == ok


@pytest.mark.parametrize("bad", [
    {"window": 10 ** 30}, {"rate": float("nan")}, {"min_exposure": float("nan")}, {"event_type": "x" * 500},
    {"report_date": "Dec 2025"}, {"report_date": "2025-13"}, {"vintage_years": 0},
    {"cred_pct": 0}, {"cred_pct": 1.5}, {"ramp": 0},
])
def test_parameters_are_bounded_and_finite(bad):
    with pytest.raises(ValueError):
        Params(**bad)


# -------------------------------------------------------------------- curves
def test_parse_curve_csv():
    out = parse_curve_file(b"t,44,New\n1,0.01,0.02\n2,0.03,0.04\n", "c.csv")
    assert list(out) == ["44", "New"] and out["New"].tolist() == [0.02, 0.04]


@pytest.mark.parametrize("text,msg", [
    (b"t,a\n1,0.1\n3,0.2\n", "no gaps"),
    (b"t,a\n1,-0.1\n", "negative"),
    (b"t,a\n1,inf\n", "not finite"),
    (b"t\n1\n", "at least one"),
])
def test_bad_curve_files(text, msg):
    with pytest.raises(CurveError, match=msg):
        parse_curve_file(text, "c.csv")


def test_curve_file_type():
    with pytest.raises(CurveError, match="csv or .xlsx"):
        parse_curve_file(b"", "c.txt")
