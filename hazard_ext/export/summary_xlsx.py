"""Project summary workbook: every zip under every scenario, with the analytics a reviewer
needs without opening each result.

Sheets
  Summary              one row per zip and scenario: status, headline LGDs, fitted parameters
  LGD_by_TS            long table: zip, scenario, TermStep, final LGD and its components
  LGD_final_wide       final LGD by TermStep, one column per zip and scenario (chart-ready)
  Scenario_deltas      each scenario against the first: exposure-weighted and by TermStep
  Cumulative_recovery  cumulative undiscounted recovery from TermStep 1 by remaining step, next to
                       the client's applied curve where present
  Exposure_credibility per zip and scenario by TermStep: exposure, last observed and credible
                       bucket, months added by the tail
  Charts               final LGD by TermStep for every scenario, one chart per zip
  M_<zip>_<scenario>   marginal recoveries by TermStep for the remaining steps (final basis):
                       rows TermStep, columns remaining step 1..K, as % of the balance at that TermStep
"""
from __future__ import annotations

import re

import numpy as np

from ..engine.core import SHAPES, ExtensionResult
from ._xlsx import (build_xlsx, formats, marginals_title, unique_sheet_name, write_cells, write_headings,
                    write_marginals_sheet, write_num)
from .tables import final_marginals, vintage_text

__all__ = ["build_summary_workbook", "final_marginals"]     # final_marginals kept here for older imports

SERIES_COLOURS = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#4a3aa7", "#e34948"]

SUMMARY_HEADINGS = [
    "Zip", "Category", "Scenario", "Out of date", "Status", "Shape", "Vintages", "Report month", "Discount rate",
    "Σ exposure at default (R)", "TermSteps with an LGD", "Target TermStep", "MaxBucket", "MinExposure (R)",
    "Original LGD", "LGD exponential", "LGD log-normal", "LGD log-logistic", "LGD selected", "Final LGD", "Change",
    "λ", "μ", "σ", "α", "β", "Half-life (months)", "Months in the fit", "Parameters on a bound",
    "Max own less derived", "Balance factor at Target", "Checks not passed", "Computed at",
    "Vintages kept", "Vintages in data", "Share of balance kept", "TermSteps where final LGD falls"]
_SUMMARY_LGD_COLS = set(range(14, 21)) | {29, 30}
_SUMMARY_FMT = {8: "pct", 9: "money", 13: "money", 21: "num", 22: "num", 23: "num", 24: "num", 25: "num",
                26: "num", 35: "pct"}


def _wavg(w: np.ndarray, x: np.ndarray) -> float:
    """Exposure-weighted mean over the TermSteps both arrays cover (the LGD table may stop
    before the last observed TermStep when the Target is lower), ignoring blanks."""
    m = min(len(w), len(x))
    w = np.asarray(w, dtype=float)[:m]
    x = np.asarray(x, dtype=float)[:m]
    ok = np.isfinite(x) & np.isfinite(w)
    s = float(w[ok].sum())
    return float((w[ok] * x[ok]).sum() / s) if s > 0 else float("nan")


def _sheet_name(used: set, *parts: str) -> str:
    return unique_sheet_name(used, "_".join(re.sub(r"[^A-Za-z0-9]+", "", p)[:12] for p in parts))


def build_summary_workbook(project_name: str, items: list[dict], applied: dict[str, np.ndarray],
                           k_max: int = 120) -> bytes:
    """items: one dict per computed result with keys
         zip, category, scenario, scenario_id, dataset_id, stale, computed_at, applied_label, res (ExtensionResult)
       applied: label -> face-basis monthly curve (the client's applied curves)."""
    items = sorted(items, key=lambda it: (it["zip"], it["scenario"]))
    return build_xlsx(lambda wb: _fill(wb, project_name, items, applied, k_max))


def _fill(wb, project_name, items, applied, k_max) -> None:
    f = formats(wb)
    scenarios = list(dict.fromkeys(it["scenario"] for it in items))
    zips = list(dict.fromkeys(it["zip"] for it in items))

    # ============================================================== Summary
    ws = wb.add_worksheet("Summary")
    ws.write_string(0, 0, f"LGD tail extension: {project_name}", f["title"])
    ws.write_string(1, 0, "One row per zip and scenario. LGDs are weighted by the exposure at default of each TermStep; "
                          "the Final LGD (after the hand-over fix) over the own-row TermSteps within the Target.",
                    f["note"])
    write_headings(ws, 3, SUMMARY_HEADINGS, f["head"], 48)

    def summary_fmt(c):
        return f[_SUMMARY_FMT[c]] if c in _SUMMARY_FMT else f["lgd"] if c in _SUMMARY_LGD_COLS else f["int"]

    for i, it in enumerate(items):
        res: ExtensionResult = it["res"]
        cfg, avg, L = res.config, res.averages, res.lgd_ts
        row = [it["zip"], it["category"], it["scenario"], "yes" if it["stale"] else "", cfg["status"],
               cfg["shape_label"], vintage_text(cfg), cfg["report_month"], cfg["rate"], avg["exposure_total"], res.n,
               cfg["target_ts"], cfg["max_bucket"], cfg["min_exposure"], avg["lgd_orig"], avg["lgd_exp"],
               avg["lgd_logn"], avg["lgd_ll"], avg["lgd_selected"], avg["lgd_final"], avg["change"], cfg["lam"], cfg["mu"],
               cfg["sigma"], cfg["alpha"], cfg["beta"], cfg["half_life"], cfg["fit_points"], cfg["on_bound"],
               float(np.nanmax(np.abs(L["own_less_derived"]))) if np.isfinite(L["own_less_derived"]).any() else None,
               cfg["balance_factor_target"], len(res.warnings), it["computed_at"],
               cfg["cohorts_included"], cfg["cohorts_total"], cfg["exposure_share"], cfg["fix_falls"]]
        write_cells(ws, 4 + i, row, summary_fmt)
    ws.set_column(0, 2, 18)
    ws.set_column(3, len(SUMMARY_HEADINGS) - 1, 13)
    ws.autofilter(3, 0, max(3 + len(items), 4), len(SUMMARY_HEADINGS) - 1)
    ws.freeze_panes(4, 3)

    # ============================================================ LGD_by_TS
    ws = wb.add_worksheet("LGD_by_TS")
    heads = ["Zip", "Scenario", "TermStep", "Source", "LGD final", "LGD before hand-over fix", "Blended LGD",
             "Blend weight w", "Own-row LGD", "Derived LGD", "Own row less derived", "Balance factor"]
    keys = ["lgd_final", "lgd_before_fix", "lgd_blended", "blend_weight", "lgd_own", "lgd_derived",
            "own_less_derived", "balance_factor"]
    write_headings(ws, 0, heads, f["head"], 40)
    r = 1
    for it in items:
        L = it["res"].lgd_ts
        for i in range(len(L["ts"])):
            ws.write_string(r, 0, it["zip"])
            ws.write_string(r, 1, it["scenario"])
            ws.write_number(r, 2, int(L["ts"][i]))
            ws.write_string(r, 3, str(L["source"][i]))
            for c, key in enumerate(keys, start=4):
                write_num(ws, r, c, L[key][i], f["lgd"])
            r += 1
    ws.set_column(0, 1, 18)
    ws.set_column(2, len(heads) - 1, 14)
    ws.freeze_panes(1, 3)
    ws.autofilter(0, 0, max(r - 1, 1), len(heads) - 1)

    # ======================================================= LGD_final_wide
    ws = wb.add_worksheet("LGD_final_wide")
    ws.write_string(0, 0, "Final LGD by TermStep. One column per zip and scenario.", f["note"])
    ws.write_string(1, 0, "TermStep", f["head"])
    for c, it in enumerate(items, start=1):
        ws.write_string(1, c, f"{it['zip']} | {it['scenario']}", f["head"])
    T_max = max(len(it["res"].lgd_ts["ts"]) for it in items)
    ws.set_row(1, 40)
    for i in range(T_max):
        ws.write_number(2 + i, 0, i + 1)
        for c, it in enumerate(items, start=1):
            L = it["res"].lgd_ts
            if i < len(L["ts"]):
                write_num(ws, 2 + i, c, L["lgd_final"][i], f["lgd"])
    ws.set_column(0, 0, 10)
    ws.set_column(1, len(items), 16)
    ws.freeze_panes(2, 1)
    ws.autofilter(1, 0, 1 + T_max, len(items))

    # ======================================================= Scenario_deltas
    ws = wb.add_worksheet("Scenario_deltas")
    base_name = scenarios[0] if scenarios else ""
    ws.write_string(0, 0, f"Each scenario against \"{base_name}\" (the first scenario). Negative = lower LGD than the "
                          f"base scenario.", f["note"])
    heads = ["Zip", "Scenario", "Base scenario", "Final LGD (weighted)", "Base final LGD (weighted)",
             "Difference (weighted)", "Largest difference by TermStep", "At TermStep"]
    write_headings(ws, 2, heads, f["head"], 40)
    by_key = {(it["zip"], it["scenario"]): it for it in items}
    r = 3
    delta_series = []
    for it in items:
        base = by_key.get((it["zip"], base_name))
        if it["scenario"] == base_name or base is None:
            continue
        a, b = it["res"], base["res"]
        n = min(len(a.lgd_ts["ts"]), len(b.lgd_ts["ts"]))
        d = np.asarray(a.lgd_ts["lgd_final"][:n]) - np.asarray(b.lgd_ts["lgd_final"][:n])
        k = int(np.nanargmax(np.abs(d))) if n and np.isfinite(d).any() else 0
        row = [it["zip"], it["scenario"], base_name, a.averages["lgd_final"], b.averages["lgd_final"],
               a.averages["lgd_final"] - b.averages["lgd_final"], float(d[k]) if n else None, k + 1 if n else None]
        write_cells(ws, r, row, lambda c: f["int"] if c == 7 else f["lgd"])
        delta_series.append((f"{it['zip']} | {it['scenario']} less {base_name}", d))
        r += 1
    first_end = max(r - 1, 3)
    r += 2
    ws.write_string(r, 0, "Difference in final LGD by TermStep", f["bold"])
    r += 1
    ws.write_string(r, 0, "TermStep", f["head"])
    for c, (name, _) in enumerate(delta_series, start=1):
        ws.write_string(r, c, name, f["head"])
    ws.set_row(r, 40)
    for i in range(T_max):
        ws.write_number(r + 1 + i, 0, i + 1)
        for c, (_, d) in enumerate(delta_series, start=1):
            if i < len(d):
                write_num(ws, r + 1 + i, c, d[i], f["lgd"])
    ws.set_column(0, 2, 18)
    ws.set_column(3, max(10, len(delta_series)), 16)
    ws.freeze_panes(3, 2)
    ws.autofilter(2, 0, first_end, len(heads) - 1)

    # ==================================================== Cumulative_recovery
    ws = wb.add_worksheet("Cumulative_recovery")
    ws.write_string(0, 0, "Cumulative undiscounted recovery from TermStep 1 by remaining step, as a share of the balance at "
                          "default: the selected extended row of each zip and scenario, and the client's applied curve "
                          "(face basis) where one exists.", f["note"])
    cols = []
    for it in items:
        res = it["res"]
        sel = SHAPES.index(res.config["shape"])
        mb = int(res.config["max_bucket"])
        cols.append((f"{it['zip']} | {it['scenario']}", np.cumsum(res.extended_row(sel, 1)[1:mb + 1])))
    for label in dict.fromkeys(it.get("applied_label") for it in items):
        if label and label in applied:
            cols.append((f"Client applied {label}", np.cumsum(applied[label])))
    ws.write_string(1, 0, "Remaining step", f["head"])
    for c, (name, _) in enumerate(cols, start=1):
        ws.write_string(1, c, name, f["head"])
    ws.set_row(1, 40)
    K = max((len(v) for _, v in cols), default=0)
    for i in range(K):
        ws.write_number(2 + i, 0, i + 1)
        for c, (_, v) in enumerate(cols, start=1):
            if i < len(v):
                write_num(ws, 2 + i, c, v[i], f["lgd"])
    ws.set_column(0, 0, 14)
    ws.set_column(1, max(1, len(cols)), 18)
    ws.freeze_panes(2, 1)
    ws.autofilter(1, 0, 1 + max(K, 1), len(cols))

    # =================================================== Exposure_credibility
    ws = wb.add_worksheet("Exposure_credibility")
    heads = ["Zip", "Scenario", "TermStep", "Exposure at default (R)", "Last observed bucket", "Last credible bucket",
             "Anchor window starts", "Months added by the tail", "Original LGD"]
    cols = [("exposure", "money"), ("last_obs", "int"), ("last_cred", "int"), ("win_start", "int"),
            ("months_added", "int"), ("lgd_orig", "lgd")]
    write_headings(ws, 0, heads, f["head"], 40)
    r = 1
    for it in items:
        res = it["res"]
        for i in range(res.n):
            ws.write_string(r, 0, it["zip"])
            ws.write_string(r, 1, it["scenario"])
            ws.write_number(r, 2, int(res.results["ts"][i]))
            for c, (key, fmt) in enumerate(cols, start=3):
                write_num(ws, r, c, res.results[key][i], f[fmt])
            r += 1
    ws.set_column(0, 1, 18)
    ws.set_column(2, len(heads) - 1, 14)
    ws.freeze_panes(1, 3)
    ws.autofilter(0, 0, max(r - 1, 1), len(heads) - 1)

    # =============================================================== Charts
    wsc = wb.add_worksheet("Charts")
    wsc.write_string(0, 0, "Final LGD by TermStep for every scenario, one chart per zip (data on LGD_final_wide)", f["bold"])
    for zi, z in enumerate(zips):
        ch = wb.add_chart({"type": "scatter", "subtype": "straight"})
        k = 0
        for c, it in enumerate(items, start=1):
            if it["zip"] != z:
                continue
            ch.add_series({"name": it["scenario"], "categories": ["LGD_final_wide", 2, 0, 1 + T_max, 0],
                           "values": ["LGD_final_wide", 2, c, 1 + T_max, c], "marker": {"type": "none"},
                           "line": {"width": 1.75, "color": SERIES_COLOURS[k % len(SERIES_COLOURS)]}})
            k += 1
        ch.set_title({"name": f"{z}: final LGD by TermStep"})
        ch.set_x_axis({"name": "TermStep", "min": 0})
        ch.set_y_axis({"name": "LGD", "num_format": "0.00"})
        ch.set_size({"width": 640, "height": 340})
        wsc.insert_chart(2 + (zi // 2) * 18, (zi % 2) * 10, ch)

    # ======================================================= marginal sheets
    used: set = set()
    for it in items:
        ws = wb.add_worksheet(_sheet_name(used, "M", it["zip"], it["scenario"]))
        write_marginals_sheet(ws, f, marginals_title(f"{it['zip']} | {it['scenario']}", it["res"]), it["res"], k_max)
