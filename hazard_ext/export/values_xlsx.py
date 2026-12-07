"""Values-only Excel workbook for one zip under one scenario, laid out like the slim workbook."""
from __future__ import annotations

import numpy as np

from ..engine.core import SHAPE_LABELS, SHAPES, ExtensionResult
from ._xlsx import NAVY, build_xlsx, formats, write_value
from .tables import AVERAGE_LABELS, CONFIG_LABELS, FIT_COLUMNS, LGD_TS_COLUMNS, PARAM_LABELS, RESULT_COLUMNS

GREEN, ORANGE, GREY = "#5FA93C", "#C2410C", "#A6A6A6"
# number formats for the Parameters and Derived blocks (anything else is shown as it is)
VALUE_FMT = {"rate": "pct", "min_exposure": "money", "cred_pct": "pct", "lgd_ts1_final": "lgd", "exposure_share": "pct", "v": "num", "lam": "num", "mu": "num",
             "sigma": "num", "alpha": "num", "beta": "num", "wsse_exp": "sci", "wsse_logn": "sci", "wsse_ll": "sci",
             "half_life": "num", "logn_peak": "num", "ll_peak": "num", "level_ts1_selected": "sci",
             "balance_factor_target": "num"}
STATUS = {"PASS": ("#E3F1DC", "#2F6B1A"), "WARN": ("#FFF1CC", "#8A5A00"), "FAIL": ("#FBE0DA", "#9C1C0C")}


def build_values_workbook(res: ExtensionResult, dataset_name: str, scenario_name: str, filename: str = "") -> bytes:
    return build_xlsx(lambda wb: _fill(wb, res, dataset_name, scenario_name, filename), streaming=False)


def _table(wb, f, name: str, data: dict, columns) -> None:
    ws = wb.add_worksheet(name)
    for c, (key, heading, fmt) in enumerate(columns):
        ws.write(0, c, heading, f["head"])
        for i, v in enumerate(data[key]):
            write_value(ws, 1 + i, c, v.item() if hasattr(v, "item") else v, f[fmt])
    ws.set_row(0, 40)
    ws.set_column(0, len(columns) - 1, 15)
    ws.freeze_panes(1, 1)
    ws.autofilter(0, 0, len(data[columns[0][0]]), len(columns) - 1)


def _triangle(wb, f, name: str, tri: np.ndarray, n: int, fmt) -> None:
    """Rows are TermSteps 1..n, columns buckets 1..n; cells with b < ts stay blank."""
    ws = wb.add_worksheet(name)
    ws.write(0, 0, "TermStep \\ bucket", f["head"])
    ws.write_row(0, 1, list(range(1, n + 1)), f["head"])
    for ts in range(1, n + 1):
        ws.write_number(ts, 0, ts, f["head"])
        ws.write_row(ts, ts, tri[ts, ts:n + 1].tolist(), fmt)
    ws.set_column(0, 0, 14)
    ws.set_column(1, n, 11)
    ws.freeze_panes(1, 1)
    ws.autofilter(0, 0, n, n)


def _fill(wb, res: ExtensionResult, dataset_name: str, scenario_name: str, filename: str) -> None:
    f = formats(wb, **{k: {"bold": True, "align": "center", "bg_color": bg, "font_color": fc} for k, (bg, fc) in STATUS.items()})
    p, cfg, avg = res.params, res.config, res.averages

    # ------------------------------------------------------------------ Summary
    ws = wb.add_worksheet("Summary")
    ws.write(0, 0, "LGD tail extension (values export)", f["title"])
    ws.write_string(1, 0, f"Zip: {dataset_name}" + (f"  ({filename})" if filename else "")
                    + f"   |   Scenario: {scenario_name}   |   Status: {cfg['status']}", f["note"])
    r = 3
    ws.write(r, 0, "Exposure-weighted over all TermSteps (Final LGD: over the own-row TermSteps within the Target)", f["bold"])
    for key, label in AVERAGE_LABELS:
        r += 1
        ws.write(r, 0, label)
        write_value(ws, r, 1, avg.get(key), f["lgd"])
    r += 2
    ws.write(r, 0, "Checks", f["bold"])
    for ch in res.checks:
        r += 1
        ws.write(r, 0, ch["check"])
        ws.write(r, 1, ch["status"], f[ch["status"]])
        ws.write(r, 2, ch["detail"])
    r += 2
    ws.write(r, 0, "Parameters", f["bold"])
    for key, label in PARAM_LABELS:
        r += 1
        ws.write(r, 0, label)
        write_value(ws, r, 1, p.get(key), f.get(VALUE_FMT.get(key)))
    r += 2
    ws.write(r, 0, "Derived", f["bold"])
    for key, label in CONFIG_LABELS:
        r += 1
        ws.write(r, 0, label)
        write_value(ws, r, 1, cfg.get(key), f.get(VALUE_FMT.get(key)))
    ws.set_column(0, 0, 52)
    ws.set_column(1, 1, 18, f["text"])
    ws.set_column(2, 2, 70)

    # ------------------------------------------------------------------- tables
    _table(wb, f, "Results", res.results, RESULT_COLUMNS)
    _table(wb, f, "LGD_Target", res.lgd_ts, LGD_TS_COLUMNS)
    _table(wb, f, "Fit", res.fit, FIT_COLUMNS)

    # ---------------------------------------------------- chart data, TermStep 1
    mb = int(cfg["max_bucket"])
    cur = res.curve(1)
    wsd = wb.add_worksheet("Chart_Data")
    heads = ["Bucket", "Observed", *(SHAPE_LABELS[k] for k in SHAPES)]
    for j, h in enumerate(heads):
        wsd.write(0, j, h, f["head"])
    for i, b in enumerate(cur["bucket"]):
        wsd.write_number(1 + i, 0, b)
        for j, key in enumerate(["observed", *SHAPES], start=1):
            v = cur[key][i]
            if v is not None and v > 0:                       # zero cannot be drawn on a log axis
                wsd.write_number(1 + i, j, v)
    rows = len(cur["bucket"])
    wsd.freeze_panes(1, 0)
    wsd.autofilter(0, 0, rows, len(heads) - 1)

    # ------------------------------------------------------------------- charts
    wsc = wb.add_worksheet("Charts")
    wsc.write_string(0, 0, f"{dataset_name}, {scenario_name}", f["title"])
    ch = wb.add_chart({"type": "scatter", "subtype": "straight"})
    ch.add_series({"name": "Observed", "categories": ["Chart_Data", 1, 0, rows, 0], "values": ["Chart_Data", 1, 1, rows, 1],
                   "marker": {"type": "circle", "size": 3, "fill": {"color": GREY}, "border": {"none": True}},
                   "line": {"none": True}})
    for j, (key, colour) in enumerate(zip(SHAPES, (NAVY, GREEN, ORANGE)), start=2):
        ch.add_series({"name": SHAPE_LABELS[key], "categories": ["Chart_Data", 1, 0, rows, 0],
                       "values": ["Chart_Data", 1, j, rows, j], "marker": {"type": "none"},
                       "line": {"width": 1.75, "color": colour}})
    ch.set_title({"name": "TermStep 1 recoveries, observed and fitted"})
    ch.set_x_axis({"name": "Months since default", "min": 0, "max": mb})
    ch.set_y_axis({"name": "Recovery rate (log scale)", "log_base": 10, "num_format": "0.0E+0"})
    ch.set_size({"width": 720, "height": 380})
    wsc.insert_chart("A3", ch)

    n, T = res.n, len(res.lgd_ts["ts"])
    rcol = {k: i for i, (k, _, _) in enumerate(RESULT_COLUMNS)}
    tcol = {k: i for i, (k, _, _) in enumerate(LGD_TS_COLUMNS)}
    ch = wb.add_chart({"type": "scatter", "subtype": "straight"})
    for name, sheet, col, last, colour, dash in (("Original", "Results", rcol["lgd_orig"], n, GREY, "dash"),
                                                ("Extended", "Results", rcol["lgd_selected"], n, NAVY, "solid"),
                                                ("LGD FINAL to Target", "LGD_Target", tcol["lgd_final"], T, GREEN, "solid")):
        ch.add_series({"name": name, "categories": [sheet, 1, 0, last, 0], "values": [sheet, 1, col, last, col],
                       "marker": {"type": "none"}, "line": {"width": 1.75, "color": colour, "dash_type": dash}})
    ch.set_title({"name": "LGD by TermStep"})
    ch.set_x_axis({"name": "TermStep (months in default)", "min": 0, "max": T})
    ch.set_y_axis({"name": "LGD", "num_format": "0%", "max": 1})
    ch.set_size({"width": 720, "height": 380})
    wsc.insert_chart("M3", ch)

    # ---------------------------------------------------------------- triangles
    _triangle(wb, f, "Obs_R", res.R, n, f["tri"])
    _triangle(wb, f, "Obs_E", res.E, n, f["money"])
