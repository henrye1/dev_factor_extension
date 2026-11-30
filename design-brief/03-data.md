# 3. The data

Every figure below is real, lifted from `data/result-full.json` (zip VBALL, exponential tail,
last 5 years of vintages). Design against these, not against invented round numbers — the
shape of this data is most of the design problem.

## The four hard properties

**1. The headline numbers are nearly identical and the difference is the point.**

```
Original LGD   0.9859149129
Exponential    0.9858539904   <- selected
Log-normal     0.9858954380
Log-logistic   0.9858839873
Change        -0.0000609225
```

Four numbers agreeing to three decimal places, and the fourth decimal is the deliverable.
A conventional "big number" treatment is actively misleading here: it shows 0.99 four times.
The current build answers this with the **rail** — a single axis, auto-scaled to the spread,
with a tick per shape — so the eye reads *relative position* instead of absolute value. Keep
that idea or beat it; do not replace it with four stat cards.

Change is also almost always **negative** (extending the tail finds recoveries, which lowers
LGD) and small. Across realistic runs it spans −0.000061 to −0.0131, i.e. −0.6bp to −131bp.
Basis points may read better than decimals; the exports already quote both.

**2. Recovery rates span five orders of magnitude.**

RecoveryPct runs from ~0.10 in month 1 to ~1e-5 by month 50. Every chart of it is on a **log
y-axis** and must stay that way. Zeros and negatives exist and must be dropped silently, not
drawn as gaps at the floor.

**3. Tables are wide and long.**

| Table | Columns | Rows | Note |
|---|---|---|---|
| Results by TermStep | 18 | up to ~70 | Widest. Three triplets of near-identical columns (level ×3, LGD ×3) |
| LGD to Target | 7 | up to 300+ | Longest. Has a `source` column that flips from "Own row" to "Derived" partway down — an important visual boundary |
| Fit | 3 | 25 | Small |
| Parameters used | 3 | 10 | Small |

All are numeric, all want tabular figures and right alignment, none are currently sortable or
sticky-headed. See `data/table-*.csv` for the real contents.

**4. Precision varies wildly by column, in the same row.**

```
exposure      30,120,981.71      money, thousands separator, 2dp
obs_pv        0.1542705913       4dp is enough
lgd_orig      0.8457294087       4dp on screen, 10dp in the export
win_sum       7.4856e-05         scientific
level_exp     1.1693e-04         scientific, 6 significant figures in the table
wsse_exp      9.6e-08            scientific, 1dp
months_added  361                plain integer
half_life     12.6               1dp, with a unit
ts            1                  plain integer
```

A single formatter will not do. The current rules live in `fmt` in `js/ui.js`: `lgd` (4dp,
snapping |v|<5e-5 to 0), `signed` (explicit + / −), `money`, `moneyShort` (R36.4m / R1.23bn),
`pct`, `num(d)`, `sci`, `int`, `date`. Any redesign needs an equivalent set.

## Config — the facts behind a result

```
event_type Lifetime      category ALL        rows 1830
rate 0.15 (from debug.json)                  v 0.9884207332
report_month 2026-06     report_month_data 2026-06
vintages 60 of 71, 2021-07 onward, 83.5% of exposure at default
n_obs 59                 target_ts 300       max_bucket 420
min_exposure 100,000,000 fit_start 24        fit_points 25   ref_cred 59
λ 0.0551   μ 3.4290  σ 0.2624   α 30.7502  β 5.9176
wsse  exp 9.6e-08   logn 7.1e-08   ll 6.9e-08
half_life 12.57 months   logn_peak 28.79   ll_peak 29.03
on_bound ""              status READY       balance_factor_target 0.8410
```

`on_bound` is a space-separated list of Greek letters that finished at the edge of their
search range — `"μ β"` is a real value. It drives the Parameters-identified check and should
be visually tied to the parameters it names, which the current build does only weakly.

## Status and checks

Three checks, always present, each PASS / WARN / FAIL with a one-sentence detail:

```json
[{"check": "Fit window",                "status": "PASS", "detail": "25 months"},
 {"check": "Parameters identified",      "status": "PASS", "detail": "All parameters inside their search range"},
 {"check": "Balance factor at target",   "status": "PASS", "detail": "0.840958"}]
```

All three PASS → **READY**. Anything else → **ATTENTION**. There is no FAIL-only state in
practice; ATTENTION covers both. A WARN result is still a usable number — the design must not
make ATTENTION look like an error, but must not let it pass unnoticed either. This is the
subtlest status problem in the app.

## Greek letters are load-bearing

λ μ σ α β appear in labels, table cells, chart legends and help text, and the fonts are
subset accordingly (there is a Greek-range `@font-face`). Any typeface chosen must carry
these glyphs at 400 and 600 weight.

Formulas are rendered as plain text with Unicode, not MathML or KaTeX:

```
s(b) = e^(−λb)
s(b) = (1/b)·exp(−(ln b − μ)² / (2σ²))
s(b) = (b/α)^(β−1) / (1 + (b/α)^β)²
```

## Series identity

Three shapes, consistently coloured everywhere they appear — rail ticks, six charts, table
row highlight, legend. Today: exponential `#2a78d6` blue, log-normal `#1baf7a` green,
log-logistic `#eb6834` orange, with original/file `#7b869c` grey and final `#14213d` navy,
and the client's applied curve `#4a3aa7` violet. Colour is **by entity, never by rank** —
keep that rule. Six series can appear on one chart at once.

## The payload a page receives

`data/result-full.json` is a real `GET /api/projects/1/results/2/1` response (tables trimmed
to 40 rows). Also in `data/`:

| File | What |
|---|---|
| `meta-params.json` | The ten settings with their descriptions and defaults |
| `project.json`, `matrix.json` | What the project page renders |
| `scenarios.json` | Three scenarios with their full parameter sets |
| `series.json` | LGD by TermStep per result, for the comparison chart |
| `result-curve-ts1.json` | Observed + three fitted curves by month, for the log chart |
| `compare-curves-ts1.json` | The client-curve comparison, with `curve_params` |
| `table-*.csv` | The three result tables exactly as exported |
