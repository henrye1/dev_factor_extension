"""Scenario parameters: the inputs on the workbook's Control sheet."""
from __future__ import annotations

import re
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

# Parameters that older saved scenarios, overrides and results may still carry. They are dropped
# before validation so stored data keeps loading. All but the first were retired on 20 Nov 2026,
# when the app was brought in line with the slim workbook (no overrides, no switches).
RETIRED = {"client_cohort", "method", "fit_solver", "ref_ts", "base_ts", "last_ts", "horizon", "horizon2",
           "lambda_override", "gamma_override", "mu_override", "sigma_override", "floor",
           "min_exposure_mode", "vintage_start"}

_MONTH = re.compile(r"^(\d{4})-(\d{2})(?:-(\d{2}))?$")


class Params(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    event_type: Optional[str] = Field(None, max_length=100, description="EventType in the run-off data; blank = the first one")
    rate: Optional[float] = Field(None, gt=-1, le=10, description="Discount rate p.a.; blank = InterestRate in debug.json")
    vintage_years: Optional[int] = Field(None, ge=1, le=50, description="Keep vintages from the last N years before the report date; blank = all vintages")
    report_date: Optional[str] = Field(None, max_length=10, description="Report month (YYYY-MM); blank = the last month in the data")
    min_exposure: float = Field(100_000_000.0, ge=0, le=1e15, description="Credibility cut: a bucket is credible when its exposure is at least this (R)")
    window: int = Field(12, ge=1, le=2000, description="Anchor window: the last W credible buckets set the level of the tail")
    fit_start: int = Field(24, ge=1, le=2000, description="First month of TermStep 1 used to fit the tail shapes")
    max_bucket: int = Field(420, ge=1, le=2000, description="Extension horizon: recoveries are counted to this month")
    target_ts: int = Field(300, ge=1, le=2000, description="LGD is produced for TermStep 1 to this TermStep")
    shape: Literal["exp", "logn", "ll"] = Field("logn", description="Tail shape: exp = exponential, logn = log-normal, ll = log-logistic")
    cred_pct: float = Field(0.10, gt=0, le=1, description="Hand-over: an own row has full credibility when its exposure is at least this share of TermStep 1's")
    ramp: int = Field(12, ge=1, le=2000, description="Hand-over: the own rows blend into the derived LGD over this many TermSteps before the last own row")

    @model_validator(mode="after")
    def _check(self):
        if isinstance(self.report_date, str):
            self.report_date = normalise_month(self.report_date)
        if self.target_ts > self.max_bucket:
            raise ValueError("target_ts cannot be beyond max_bucket")
        return self


def normalise_month(text: str) -> str | None:
    """'2016-08' or '2016-08-31' -> '2016-08'. Blank -> None."""
    text = text.strip()
    if not text:
        return None
    m = _MONTH.match(text)
    if not m:
        raise ValueError("report_date must be a month written as YYYY-MM")
    year, month = int(m.group(1)), int(m.group(2))
    if not (1900 <= year <= 2100 and 1 <= month <= 12):
        raise ValueError("report_date must be a month between 1900-01 and 2100-12")
    return f"{year:04d}-{month:02d}"


DEFAULTS = Params().model_dump()
FIELDS = list(Params.model_fields.keys())


def drop_retired(params: dict | None) -> dict:
    """A copy of stored parameters without the keys that no longer exist."""
    return {k: v for k, v in (params or {}).items() if k not in RETIRED}


def load_params(stored: dict | None) -> Params:
    """Validate a full parameter set as stored on a result, tolerating retired keys."""
    return Params(**{**DEFAULTS, **drop_retired(stored)})


def clean_overrides(override: dict | None) -> dict:
    """Check that a per-zip override names only known parameters. The values are validated by
    ``merge_params`` against the scenario they sit on."""
    override = dict(override or {})
    unknown = [k for k in override if k not in Params.model_fields]
    if unknown:
        raise ValueError("Unknown parameter(s): " + ", ".join(sorted(unknown)))
    return override


def merge_params(base: dict | None, override: dict | None = None) -> Params:
    """Scenario parameters with a per-zip override laid on top. Override keys win."""
    return Params(**{**DEFAULTS, **drop_retired(base), **drop_retired(override)})
