"""Curves workbook for one scenario: LGD and marginal recovery curves for every cohort.

Sheets
  Notes                   what each sheet holds and the scenario's parameters
  Curve_parameters        per cohort: the fitted parameters of each shape (λ; μ, σ; α, β), the fit
                          window and error, and the level on TermStep 1
  Level_by_TermStep       the level of each shape on every TermStep's anchor window
  LGD_by_TermStep         final LGD by TermStep, one column per cohort
  Marginal_face           month since default down the side; per cohort our selected extended
                          curve from TermStep 1 (cash as % of the balance at default), then the
                          client's applied curve per cohort
  Marginal_outstanding    the same curves as a share of the balance still outstanding each month
  Cumulative_face         cumulative recovery of every curve on Marginal_face
  M_<cohort>              marginal recoveries by TermStep for the first K remaining steps (final basis)
"""
from __future__ import annotations

import re

import numpy as np

from ..engine.applied import to_outstanding
from ..engine.core import SHAPES, ExtensionResult
from ._xlsx import (build_xlsx, formats, marginals_title, unique_sheet_name, write_marginals_sheet, write_num)
from .tables import PARAM_LABELS, vintage_text

NOTES = [
    ("Curve_parameters", "The fitted parameters of each cohort's three tail shapes, the fit window and fit error, and the "
     "level that anchors each shape on TermStep 1. Beyond the last credible bucket, RecoveryPct(ts, b) = level(ts) × s(b)."),
    ("Level_by_TermStep", "The level of each shape on every TermStep: Σ observed RecoveryPct over the anchor window ÷ "
     "Σ shape over the window."),
    ("LGD_by_TermStep", "Final LGD by TermStep per cohort: own row while observed, TermStep 1's curve rolled forward beyond, "
     "blended at the hand-over and made non-decreasing by the isotonic fit."),
    ("Marginal_face", "Marginal recovery by month since default: cash in the month as a share of the balance at "
     "default. Our selected extended curve from TermStep 1 per cohort, and the client's applied curve where uploaded."),
    ("Marginal_outstanding", "The same curves as a share of the balance still outstanding at the start of each month "
     "(how a client who applies rates to the outstanding balance sees them)."),
    ("Cumulative_face", "Cumulative recovery of every curve on Marginal_face."),
    ("M_<cohort>", "Marginal recoveries by TermStep for the first {k_max} remaining steps, final basis: cash in "
     "remaining step k as a share of the balance at the TermStep."),
    ("Out of date", "A cohort marked out of date was run before its scenario or zip data changed; run it "
     "again for current figures."),
]

PARAM_HEADINGS = [
    "Cohort", "Selected shape", "Vintages", "Fit from month", "Fit to month", "Months in the fit",
    "λ", "Half-life (months)", "WSSE exponential", "μ", "σ", "Log-normal peak month", "WSSE log-normal",
    "α", "β", "Log-logistic peak month", "WSSE log-logistic", "Parameters on a bound",
    "Level exponential, TermStep 1", "Level log-normal, TermStep 1", "Level log-logistic, TermStep 1"]
_WHOLE_NUMBER_COLS = {3, 4, 5}


def _wide(ws, f, title, note, first_col, columns, fmt) -> None:
    """columns: list of (heading, 1-D array). Row i holds index i+1 of first_col."""
    ws.write_string(0, 0, title, f["title"])
    ws.write_string(1, 0, note, f["note"])
    ws.set_row(3, 48)
    ws.write_string(3, 0, first_col, f["head"])
    for c, (head, _) in enumerate(columns, start=1):
        ws.write_string(3, c, head, f["head"])
    n = max((len(v) for _, v in columns), default=0)
    for i in range(n):
        ws.write_number(4 + i, 0, i + 1)
        for c, (_, v) in enumerate(columns, start=1):
            if i < len(v):
                write_num(ws, 4 + i, c, v[i], fmt)
    ws.set_column(0, 0, 12)
    ws.set_column(1, max(1, len(columns)), 17)
    ws.freeze_panes(4, 1)
    ws.autofilter(3, 0, 3 + max(n, 1), len(columns))


def _parameter_row(it: dict) -> list:
    res: ExtensionResult = it["res"]
    c, lv = res.config, res.levels
    return [it["zip"], c["shape_label"], vintage_text(c), c["fit_start"], c["ref_cred"], c["fit_points"],
            c["lam"], c["half_life"], c["wsse_exp"], c["mu"], c["sigma"], c["logn_peak"], c["wsse_logn"],
            c["alpha"], c["beta"], c["ll_peak"], c["wsse_ll"], c["on_bound"], lv[0, 1], lv[1, 1], lv[2, 1]]


def build_curves_workbook(project_name: str, scenario_name: str, items: list[dict],
                          applied: dict[str, np.ndarray], k_max: int = 120) -> bytes:
    """items: one per cohort with keys zip, category, stale, res (ExtensionResult), applied_label."""
    items = sorted(items, key=lambda it: it["zip"])
    return build_xlsx(lambda wb: _fill(wb, project_name, scenario_name, items, applied, k_max))


def _fill(wb, project_name, scenario_name, items, applied, k_max) -> None:
    f = formats(wb)

    # ---------------------------------------------------------------- Notes
    ws = wb.add_worksheet("Notes")
    ws.set_column(0, 0, 36)
    ws.set_column(1, 1, 110)
    ws.write_string(0, 0, f"{project_name}, {scenario_name}: LGD and recovery curves", f["title"])
    for i, (k, v) in enumerate(NOTES, start=2):
        ws.write_string(i, 0, k, f["bold"])
        ws.write_string(i, 1, v.format(k_max=k_max))
    r = len(NOTES) + 3
    ws.write_string(r, 0, "Scenario parameters", f["bold"])
    params = items[0]["res"].params if items else {}
    for key, label in PARAM_LABELS:
        r += 1
        ws.write_string(r, 0, label)
        v = params.get(key)
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            ws.write_number(r, 1, v)
        else:
            ws.write_string(r, 1, "" if v is None else str(v))
    r += 2
    ws.write_string(r, 0, "Cohort", f["head"])
    ws.write_string(r, 1, "Shape, vintages, client applied curve, status", f["head"])
    for it in items:
        r += 1
        cfg = it["res"].config
        ws.write_string(r, 0, it["zip"])
        ws.write_string(r, 1, f"{cfg['shape_label']}; {vintage_text(cfg).lower()}; "
                              f"client applied curve {it.get('applied_label') or 'none'}; "
                              f"{'out of date' if it['stale'] else 'current'}")

    # ------------------------------------------------------ Curve_parameters
    ws = wb.add_worksheet("Curve_parameters")
    ws.write_string(0, 0, f"{scenario_name}: the parameters behind every cohort's forecast curves", f["title"])
    ws.write_string(1, 0, "Shapes: exponential e^(−λb); log-normal (1/b)·exp(−(ln b − μ)²/(2σ²)); log-logistic "
                          "(b/α)^(β−1)/(1+(b/α)^β)². Each is fitted on TermStep 1 from the fit start to its last credible "
                          "bucket and levelled on the anchor window of each TermStep.", f["note"])
    ws.set_row(3, 48)
    for c, h in enumerate(PARAM_HEADINGS):
        ws.write_string(3, c, h, f["head"])
    for i, it in enumerate(items):
        for c, v in enumerate(_parameter_row(it)):
            if isinstance(v, str):
                ws.write_string(4 + i, c, v)
            else:
                write_num(ws, 4 + i, c, v, None if c in _WHOLE_NUMBER_COLS else f["num"])
    ws.set_column(0, 0, 12)
    ws.set_column(1, 2, 22)
    ws.set_column(3, len(PARAM_HEADINGS) - 1, 14)
    ws.freeze_panes(4, 1)
    ws.autofilter(3, 0, 3 + max(len(items), 1), len(PARAM_HEADINGS) - 1)

    # ----------------------------------------------------- Level_by_TermStep
    level_cols = [(f"{it['zip']} level {lab}", np.asarray(it["res"].results[key], dtype=float))
                  for it in items
                  for key, lab in (("level_exp", "exponential"), ("level_logn", "log-normal"), ("level_ll", "log-logistic"))]
    _wide(wb.add_worksheet("Level_by_TermStep"), f, f"{scenario_name}: level of each shape by TermStep",
          "The level that anchors the shape on the TermStep's window of credible buckets.", "TermStep", level_cols, f["num"])

    # ------------------------------------------------------- LGD_by_TermStep
    cols = [(f"{it['zip']} final LGD", np.asarray(it["res"].lgd_ts["lgd_final"], dtype=float)) for it in items]
    _wide(wb.add_worksheet("LGD_by_TermStep"), f, f"{scenario_name}: LGD by TermStep",
          "Final LGD per cohort.", "TermStep", cols, f["lgd"])

    # ------------------------------------------------- marginal curves
    face_cols = []
    for it in items:
        res: ExtensionResult = it["res"]
        sel = SHAPES.index(res.config["shape"])
        mb = int(res.config["max_bucket"])
        face_cols.append((f"{it['zip']} ours ({res.config['shape_label']})", res.extended_row(sel, 1)[1:mb + 1]))
    for it in items:
        ap = it.get("applied_label")
        if ap and ap in applied:
            face_cols.append((f"{it['zip']} client applied {ap}", np.asarray(applied[ap], dtype=float)))

    _wide(wb.add_worksheet("Marginal_face"), f, f"{scenario_name}: marginal recovery by month since default, face basis",
          "Cash in the month as a share of the balance at default. Our curve is the selected extended row of TermStep 1.",
          "Month", face_cols, f["tri"])
    _wide(wb.add_worksheet("Marginal_outstanding"), f,
          f"{scenario_name}: marginal recovery by month since default, outstanding basis",
          "Cash in the month as a share of the balance still outstanding at the start of that month. Blank once nothing "
          "is outstanding.", "Month", [(h, to_outstanding(v)) for h, v in face_cols], f["tri"])
    _wide(wb.add_worksheet("Cumulative_face"), f, f"{scenario_name}: cumulative recovery by month since default",
          "Running total of Marginal_face, as a share of the balance at default.",
          "Month", [(h, np.cumsum(np.where(np.isfinite(v), v, 0.0))) for h, v in face_cols], f["lgd"])

    # ------------------------------------------------- per-cohort marginals
    used: set = set()
    for it in items:
        ws = wb.add_worksheet(unique_sheet_name(used, "M_" + re.sub(r"[^A-Za-z0-9]+", "", it["zip"])[:20]))
        write_marginals_sheet(ws, f, marginals_title(f"{it['zip']} under {scenario_name}", it["res"]), it["res"], k_max)
