"""What the exports share apart from Excel mechanics: the column definitions of the result tables
(headings as in the workbook), the parameter labels, CSV output, the vintage wording and the
final-basis marginals."""
from __future__ import annotations

import csv
import io

import numpy as np

# (key, heading, format)
RESULT_COLUMNS = [
    ("ts", "TermStep", "int"),
    ("exposure", "Exposure at default (R)", "money"),
    ("last_obs", "Last observed bucket", "int"),
    ("last_cred", "Last credible bucket", "int"),
    ("win_start", "Anchor window starts", "int"),
    ("obs_pv", "Observed PV to last credible", "lgd"),
    ("lgd_orig_unfloored", "Original LGD before floor", "lgd"),
    ("lgd_orig", "Original LGD (risk suite, rebuilt)", "lgd"),
    ("win_sum", "Observed recoveries in window", "sci"),
    ("level_exp", "Level exponential", "sci"),
    ("level_logn", "Level log-normal", "sci"),
    ("level_ll", "Level log-logistic", "sci"),
    ("lgd_exp", "LGD exponential", "lgd"),
    ("lgd_logn", "LGD log-normal", "lgd"),
    ("lgd_ll", "LGD log-logistic", "lgd"),
    ("lgd_selected", "LGD selected", "lgd"),
    ("change", "Change vs original", "lgd"),
    ("months_added", "Months added by the tail", "int"),
]

LGD_TS_COLUMNS = [
    ("ts", "TermStep", "int"),
    ("balance_factor", "Balance factor (TermStep 1 curve)", "lgd"),
    ("lgd_own", "Own-row LGD (Results)", "lgd"),
    ("lgd_derived", "Derived LGD (TermStep 1 rolled forward)", "lgd"),
    ("lgd_before_fix", "LGD before hand-over fix (own row, else derived)", "lgd"),
    ("source", "Source", "text"),
    ("own_less_derived", "Own row less derived", "lgd"),
    ("exposure", "Exposure at default (own rows)", "money"),
    ("cred_weight", "Credibility weight", "num"),
    ("ramp_weight", "Ramp weight", "num"),
    ("blend_weight", "Blend weight w", "num"),
    ("lgd_blended", "Blended LGD", "lgd"),
    ("iso_weight", "Isotonic weight", "sci"),
    ("lgd_final", "LGD FINAL (blend + isotonic)", "lgd"),
    ("iso_adjust_bp", "Isotonic adjustment (bp)", "bp"),
    ("step_before_bp", "Step before (bp)", "bp"),
    ("step_after_bp", "Step after (bp)", "bp"),
    ("never_falls", "LGD FINAL never falls?", "text"),
]

FIT_COLUMNS = [
    ("b", "Bucket b", "int"),
    ("r", "RecoveryPct, TermStep 1", "sci"),
    ("weight", "Weight (b ÷ mean b)", "num"),
]

TABLES = {"results": RESULT_COLUMNS, "lgd_ts": LGD_TS_COLUMNS, "fit": FIT_COLUMNS}

PARAM_LABELS = [
    ("event_type", "Event type (blank = the first in the data)"),
    ("rate", "Discount rate p.a. (blank = InterestRate in debug.json)"),
    ("vintage_years", "Vintages: last N years before the report date (blank = all vintages)"),
    ("report_date", "Report date (blank = the last month in the data)"),
    ("min_exposure", "Credibility cut, MinExposure (R)"),
    ("window", "Anchor window (months)"),
    ("fit_start", "Fit starts at month"),
    ("max_bucket", "Extension horizon, MaxBucket (months)"),
    ("target_ts", "Target TermStep"),
    ("shape", "Tail shape (exp, logn, ll)"),
    ("cred_pct", "Hand-over: full credibility at (% of TS1 exposure)"),
    ("ramp", "Hand-over: ramp length (TermSteps)"),
]

CONFIG_LABELS = [
    ("status", "Model status"),
    ("event_type", "Event type used"),
    ("rate", "Discount rate used"),
    ("rate_from", "Discount rate from"),
    ("v", "Monthly discount factor v"),
    ("report_month", "Report month used"),
    ("report_month_data", "Last month in the data"),
    ("vintage_start", "First vintage kept (blank = all)"),
    ("vintage_first", "Oldest vintage"),
    ("vintage_last", "Newest vintage"),
    ("cohorts_included", "Vintages kept"),
    ("cohorts_total", "Vintages in the data"),
    ("exposure_share", "Share of balance at default kept"),
    ("n_obs", "TermSteps with an LGD"),
    ("ref_cred", "Last credible bucket of TermStep 1 (end of the fit)"),
    ("fit_points", "Months in the fit"),
    ("lam", "λ, exponential"),
    ("mu", "μ, log-normal"),
    ("sigma", "σ, log-normal"),
    ("alpha", "α, log-logistic (median month)"),
    ("beta", "β, log-logistic (steepness)"),
    ("wsse_exp", "Fit error (WSSE), exponential"),
    ("wsse_logn", "Fit error (WSSE), log-normal"),
    ("wsse_ll", "Fit error (WSSE), log-logistic"),
    ("on_bound", "Parameters on the edge of their range"),
    ("half_life", "Exponential half-life (months)"),
    ("logn_peak", "Log-normal peak month"),
    ("ll_peak", "Log-logistic peak month"),
    ("shape_label", "Selected shape"),
    ("level_ts1_selected", "Level of the selected shape on TermStep 1"),
    ("balance_factor_target", "Balance factor at the Target TermStep"),
    ("own_n", "Own-row TermSteps within the Target (the hand-over point)"),
    ("lgd_ts1_final", "LGD at TermStep 1, final (after hand-over fix)"),
    ("fix_falls", "TermSteps where LGD FINAL falls (should be 0)"),
]

AVERAGE_LABELS = [
    ("lgd_final", "Final LGD (after hand-over fix, own-row TermSteps)"),
    ("lgd_orig", "Original LGD"),
    ("lgd_exp", "LGD exponential"),
    ("lgd_logn", "LGD log-normal"),
    ("lgd_ll", "LGD log-logistic"),
    ("lgd_selected", "LGD selected"),
    ("change", "Change (final less original)"),
]


def csv_table(payload: dict, table: str) -> str:
    """One result table as CSV text."""
    columns = TABLES[table]
    data = payload[table]
    out = io.StringIO()
    w = csv.writer(out, lineterminator="\n")
    w.writerow([heading for _, heading, _ in columns])
    for i in range(len(data[columns[0][0]])):
        w.writerow(["" if data[k][i] is None else data[k][i] for k, _, _ in columns])
    return out.getvalue()


def vintage_text(cfg: dict) -> str:
    """'All vintages' or the window a filtered run used, for headings and summaries."""
    if not cfg.get("vintage_filter"):
        return "All vintages"
    return (f"From {cfg['vintage_start']} ({cfg['cohorts_included']} of {cfg['cohorts_total']} vintages, "
            f"{cfg['exposure_share']:.0%} of the balance at default)")


def vintage_note(cfg: dict) -> str:
    """The short form stored in a result's summary: '' for all vintages, else 'from 2016-08 (n of m vintages)'."""
    if not cfg.get("vintage_filter"):
        return ""
    return f"from {cfg['vintage_start']} ({cfg['cohorts_included']} of {cfg['cohorts_total']} vintages)"


def final_marginals(res, k_max: int) -> np.ndarray:
    """Marginal recovery in remaining step k = 1..k_max for TermStep 1..Target, on the final basis:
    the row's own extended RecoveryPct while it is observed, TermStep 1's curve rolled forward
    beyond. Values are cash in bucket ts+k-1 as a share of the balance at ts; nan past MaxBucket."""
    cfg = res.config
    target, mb, sel = int(cfg["target_ts"]), int(cfg["max_bucket"]), ("exp", "logn", "ll").index(cfg["shape"])
    out = np.full((target, k_max), np.nan)
    c = res.base_curve
    cum_c = np.cumsum(c)
    for ts in range(1, target + 1):
        hi = min(mb, ts + k_max - 1)
        if hi < ts:
            continue
        if ts <= res.n:
            row = res.extended_row(sel, ts)[ts:hi + 1]
        else:
            factor = 1.0 - cum_c[ts - 1]
            if factor <= 0:
                continue
            row = c[ts:hi + 1] / factor
        out[ts - 1, :hi - ts + 1] = row
    return out
