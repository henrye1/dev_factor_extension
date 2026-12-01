"""The engine must reproduce the V1 slim workbook.

Golden figures: tests/golden/workbook_v1.json, read from the workbook after LibreOffice
recalculated it (the LM_FIT macro included) for the seven scenarios used to sign it off.
"""
from __future__ import annotations

import numpy as np
import pytest

from hazard_ext.engine.core import EngineError, compute
from hazard_ext.engine.fit import BOX, fit_shape, shape_values
from hazard_ext.engine.params import Params

from .conftest import load_zip, workbook_golden

GOLDEN = workbook_golden()


@pytest.mark.parametrize("case", GOLDEN["scenarios"], ids=lambda c: f"zip{c['zip']}-{c['params']}")
def test_scenarios_match_workbook(case):
    res = compute(load_zip(case["zip"]), Params(**case["params"]))
    cfg = res.config
    assert res.averages["lgd_selected"] == pytest.approx(case["lgd_selected"], abs=1e-8)
    for key in ("lam", "mu", "sigma", "alpha", "beta"):
        assert cfg[key] == pytest.approx(case[key], rel=1e-6), key
    assert cfg["fit_points"] == case["fit_points"]
    assert cfg["ref_cred"] == case["ref_cred"]
    assert cfg["on_bound"] == case["on_bound"]
    assert cfg["status"] == case["status"]
    assert [cfg["cohorts_included"], cfg["cohorts_total"]] == case["vintages"]


def test_every_termstep_matches_workbook():
    g = GOLDEN["zip11_default_exponential"]
    res = compute(load_zip("11"), Params(shape="exp"))
    for key in ("last_cred", "win_start"):
        assert res.results[key].tolist() == g[key], key
    for key in ("lgd_orig", "lgd_exp", "lgd_logn", "lgd_ll"):
        np.testing.assert_allclose(res.results[key], g[key], rtol=0, atol=1e-9, err_msg=key)
    for key in ("lgd_final", "balance_factor"):
        np.testing.assert_allclose(res.lgd_ts[key], g[key], rtol=0, atol=1e-9, err_msg=key)


def test_lgd_to_target_uses_own_rows_then_derived(zip44):
    res = compute(zip44, Params())
    L, n = res.lgd_ts, res.n
    assert (L["source"][:n] == "Own row").all() and (L["source"][n:] == "Derived").all()
    np.testing.assert_array_equal(L["lgd_final"][:n], res.results["lgd_selected"])
    # TermStep 1 rolled forward from itself is its own LGD
    assert L["lgd_derived"][0] == pytest.approx(res.results["lgd_selected"][0], abs=1e-12)


def test_original_lgd_is_running_maximum(zip44):
    r = compute(zip44, Params()).results
    np.testing.assert_array_equal(r["lgd_orig"], np.maximum.accumulate(r["lgd_orig_unfloored"]))


def test_report_date_counts_vintages_back(zip11):
    full = compute(zip11, Params(vintage_years=5))
    earlier = compute(zip11, Params(vintage_years=5, report_date="2025-12"))
    assert full.config["report_month"] == full.config["report_month_data"]
    assert earlier.config["report_month"] == "2025-12"
    assert earlier.config["vintage_start"] == "2021-01"
    assert earlier.config["cohorts_included"] > full.config["cohorts_included"]


def test_window_after_newest_vintage_is_refused(zip44):
    with pytest.raises(EngineError, match="no vintages remain"):
        compute(zip44, Params(vintage_years=1, report_date="2099-01"))


def test_too_few_fit_points_is_refused(zip44):
    with pytest.raises(EngineError, match="to fit"):
        compute(zip44, Params(fit_start=95))


def test_target_beyond_max_bucket_is_refused():
    with pytest.raises(ValueError, match="target_ts"):
        Params(target_ts=500, max_bucket=420)


@pytest.mark.parametrize("shape,true", [("exp", (np.log(0.03), 0.0)), ("logn", (3.2, np.log(0.7))),
                                        ("ll", (np.log(40.0), np.log(2.5)))])
def test_fit_recovers_known_parameters(shape, true):
    b = np.arange(5, 200, dtype=float)
    r = 0.37 * shape_values(shape, b, *true)
    out = fit_shape(shape, b, r, b / b.mean())
    k = len(BOX[shape])
    np.testing.assert_allclose(out["theta"][:k], true[:k], atol=1e-5)
    assert out["wsse"] < 1e-12 and not out["on_bound"]


def test_parameter_on_bound_is_flagged():
    b = np.arange(1, 60, dtype=float)
    r = np.full(b.shape, 0.01)                       # flat: no decay to identify
    assert fit_shape("exp", b, r, b / b.mean())["on_bound"] == ["λ"]
