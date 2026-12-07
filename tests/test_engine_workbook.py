"""The engine must reproduce the V1 slim workbook.

Golden figures: tests/golden/workbook_v1.json, read from the workbook after LibreOffice
recalculated it (the LM_FIT macro included) for the seven scenarios used to sign it off.
"""
from __future__ import annotations

import numpy as np
import pytest

from hazard_ext.engine.core import EngineError, compute, isotonic_up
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
    for key in ("lgd_before_fix", "balance_factor"):
        np.testing.assert_allclose(res.lgd_ts[key], g[key], rtol=0, atol=1e-9, err_msg=key)


def test_handover_fix_matches_workbook():
    """LGD_Target I:S and AvgFix, against the figures Excel saved in the workbook."""
    g = GOLDEN["zip11_default_loglogistic_handover"]
    res = compute(load_zip("11"), Params(shape="ll"))
    for key in ("cred_weight", "ramp_weight", "blend_weight", "lgd_blended", "lgd_final"):
        np.testing.assert_allclose(res.lgd_ts[key], g[key], rtol=0, atol=1e-10, err_msg=key)
    assert res.averages["lgd_final"] == pytest.approx(g["lgd_final_avg"], abs=1e-10)
    assert res.averages["change"] == pytest.approx(g["change"], abs=1e-10)
    assert res.config["lgd_ts1_final"] == pytest.approx(g["lgd_ts1_final"], abs=1e-10)
    assert (res.config["own_n"], res.config["fix_falls"]) == (g["own_n"], g["fix_falls"])


def test_lgd_to_target_uses_own_rows_then_derived(zip44):
    res = compute(zip44, Params())
    L, n = res.lgd_ts, res.n
    assert (L["source"][:n] == "Own row").all() and (L["source"][n:] == "Derived").all()
    np.testing.assert_array_equal(L["lgd_before_fix"][:n], res.results["lgd_selected"])
    # TermStep 1 rolled forward from itself is its own LGD
    assert L["lgd_derived"][0] == pytest.approx(res.results["lgd_selected"][0], abs=1e-12)


@pytest.mark.parametrize("target,mb", [(300, 420), (360, 420), (420, 420)])
def test_final_lgd_never_falls_and_derived_rows_hold(zip11, target, mb):
    """Past the observed TermSteps the derived rows keep their own LGD (weight 1e30); every own
    row is blended by w and the result never falls."""
    res = compute(zip11, Params(shape="ll", target_ts=target, max_bucket=mb))
    L, m = res.lgd_ts, res.config["own_n"]
    ok = np.isfinite(L["lgd_final"])
    assert (np.diff(L["lgd_final"][ok]) >= -1e-12).all() and res.config["fix_falls"] == 0
    assert m == min(res.n, target) and L["blend_weight"][m - 1] == 0      # the last own row is fully derived
    w = L["blend_weight"][:m]
    np.testing.assert_allclose(L["lgd_blended"][:m], w * L["lgd_own"][:m] + (1 - w) * L["lgd_derived"][:m], atol=1e-15)
    if target > m:
        der = L["lgd_derived"][m:]
        if (np.diff(der[np.isfinite(der)]) >= 0).all():
            np.testing.assert_allclose(L["lgd_final"][m:][np.isfinite(der)], der[np.isfinite(der)], atol=1e-12)


def _pava(y, w):
    """Textbook pool-adjacent-violators, as an independent check of isotonic_up."""
    blocks = []
    for yi, wi in zip(y, w):
        blocks.append([yi, wi, 1])
        while len(blocks) > 1 and blocks[-2][0] > blocks[-1][0]:
            b = blocks.pop()
            a = blocks.pop()
            sw = a[1] + b[1]
            blocks.append([(a[0] * a[1] + b[0] * b[1]) / sw, sw, a[2] + b[2]])
    return np.concatenate([[m] * c for m, _, c in blocks])


@pytest.mark.parametrize("seed", range(20))
def test_isotonic_up_equals_textbook_pava(seed):
    rng = np.random.default_rng(seed)
    n = int(rng.integers(1, 80))
    y = np.cumsum(rng.normal(0.001, 0.01, n))
    w = rng.uniform(1e6, 1e10, n)
    out = isotonic_up(y, w)
    assert (np.diff(out) >= -1e-15).all()
    np.testing.assert_allclose(out, _pava(y, w), rtol=0, atol=1e-13)
    assert float((w * out).sum()) == pytest.approx(float((w * y).sum()), rel=1e-12)   # pooling keeps the weighted total


def test_isotonic_up_keeps_an_increasing_series_and_pools_a_dip():
    np.testing.assert_array_equal(isotonic_up([0.1, 0.2, 0.3], [1, 1, 1]), [0.1, 0.2, 0.3])
    np.testing.assert_allclose(isotonic_up([0.5, 0.3, 0.6], [1, 3, 1]), [0.35, 0.35, 0.6])
    # a heavy (derived) point stays where it is and the light points move to it
    np.testing.assert_allclose(isotonic_up([0.9, 0.8], [1.0, 1e30]), [0.8, 0.8])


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
