"""The engine must either return finite results or raise a clear error, whatever the parameters."""
from __future__ import annotations

import random

import pandas as pd
import pytest

from hazard_ext.engine.core import EngineError, compute
from hazard_ext.engine.params import Params
from hazard_ext.engine.parse import from_runoff_frame

from .conftest import load_zip


def _random_params(rng: random.Random, n: int) -> dict:
    mb = rng.choice([1, 5, n - 1, n, n + 1, 420, 2000])
    return {
        "max_bucket": mb,
        "target_ts": rng.choice([t for t in (1, 2, n - 1, n, n + 1, 300, 2000) if t <= mb] or [1]),
        "min_exposure": rng.choice([0, 1e-9, 1e6, 1e8, 1e12]),
        "window": rng.choice([1, 2, 12, 500]),
        "fit_start": rng.choice([1, 2, 24, n, 1999]),
        "shape": rng.choice(["exp", "logn", "ll"]),
        "vintage_years": rng.choice([None, None, 1, 3, 10]),
        "report_date": rng.choice([None, None, "2020-06", "2026-07", "2099-01"]),
        "rate": rng.choice([None, 0.0, 0.2, 5.0, -0.5]),
    }


@pytest.mark.parametrize("seed", range(60))
def test_random_parameters_never_crash(seed):
    rng = random.Random(seed)
    data = load_zip("44")
    kwargs = _random_params(rng, 96)
    try:
        res = compute(data, Params(**kwargs))
    except EngineError:
        return
    j = res.to_json()                                   # serialisable
    assert len(j["lgd_ts"]["lgd_final"]) == kwargs["target_ts"]
    assert all(v is not None for v in j["results"]["lgd_selected"])
    res.curve(1)
    res.curve(res.n)


def _runoff(rows):
    return from_runoff_frame(pd.DataFrame(rows, columns=["EventType", "CohortDate", "Bucket", "ExposureAmount"]))


@pytest.mark.parametrize("shape", ["exp", "logn", "ll"])
def test_tiny_and_degenerate_files(shape):
    one = _runoff([["Lifetime", "2020-01-31", 0, 100.0], ["Lifetime", "2020-01-31", 1, 90.0]])
    all_zero = _runoff([["Lifetime", "2020-01-31", k, 0.0] for k in range(5)])
    for data in (one, all_zero):
        with pytest.raises(EngineError):
            compute(data, Params(shape=shape, target_ts=10, max_bucket=20, min_exposure=0, fit_start=1))


def test_broken_runoff_is_refused():
    gap = _runoff([["Lifetime", "2020-01-31", 0, 100.0], ["Lifetime", "2020-01-31", 2, 50.0]])
    comeback = _runoff([["Lifetime", "2020-01-31", 0, 100.0], ["Lifetime", "2020-01-31", 1, 0.0],
                        ["Lifetime", "2020-01-31", 2, 5.0]])
    for data, why in ((gap, "skips a month"), (comeback, "comes back from zero")):
        with pytest.raises(EngineError, match=why):
            compute(data, Params())
