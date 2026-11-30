# 2. The screens

Eleven views behind a hash router. Screenshots in `screens/`, named to match the headings
below, at 1500px (`--desktop`) and 900px (`--narrow`), 2× density.

Frame on every screen: a 46px dark top bar (brand, breadcrumb, Help / Users / account / sign
out), then a single scrolling column, max width 1440px, on a light grey ground. Content is
grouped into white "blocks" with a heading row and optional right-aligned actions.

---

## 00 · Sign in
`#/signin` · `screens/00-signin`

Centred card: email, password, Sign in. Rate-limited to 8 failures per account. Nothing else.
The only screen a signed-out user can reach.

---

## 01 · Projects
`#/projects` · `screens/01-projects`

A list of projects with a New project button. Each row: name, description, role, counts.
The lightest screen in the app.

---

## 02 · Project — **the hub**
`#/p/{id}` · `screens/02-project`

Where analysts spend their time. Five blocks:

1. **Matrix — "Exposure-weighted selected LGD".** Zips down, scenarios across (or pivoted).
   Each cell: the LGD to 4dp, then `from 0.9806, change −0.0002`, then the shape name, plus
   chips for *overridden*, *out of date*, *ATTENTION*, *error*, *not run*, and a vintage
   badge. Cells are clickable and keyboard-focusable; clicking opens that zip under that
   scenario. Filter chips above it hide zips or scenarios from both the matrix and the chart.
   **In production this is 7 rows × 5–10 columns and it is the densest thing in the app.**
2. **Compare final LGD by TermStep.** One line chart, switchable between "one scenario, all
   cohorts" and "one cohort, all scenarios".
3. **Zips.** A table: name, category, rows, last bucket, rate in file, opening exposure, last
   month in the data, LGD window, vintages, run-off structure, edit/delete. Below it a
   drag-and-drop zone that accepts several zips at once and reports each one's outcome as a
   line of text.
4. **Scenarios.** A table: name, tail shape, vintages, target/maxbucket, minexposure, override
   count, two export buttons, then run/copy/delete.
5. **Assistant** (only when an API key is set). A chat panel that turns typed instructions
   into proposed assumption changes, which the analyst confirms.

Top-right: Run all scenarios, Download summary (Excel), Members and curves.

---

## 03 · Result — **the deepest screen**
`#/p/{id}/zip/{did}/{sid}` · `screens/03-result`, `04-result-results-tab`, `05-result-fit-tab`

One zip under one scenario. This is a long scroll and the main redesign target. In order:

1. **Header.** Zip name, then three dense lines of context (category, vintage count and span,
   last bucket, data end, rate, opening exposure / report month / vintage window). Right side:
   a zip stepper (‹ select ›), a scenario picker, Run again, Edit scenario.
2. **Notices.** Yellow banners: out of date, or a per-check warning.
3. **Assumptions.** All ten values as label/value pairs in a wrapping grid, each with a `?`
   help button. Values specific to this zip are tinted. One Edit assumptions button opens a
   dialog with the full form plus tick boxes, and offers *save for this zip* or *save for all zips*.
4. **Headline.** A horizontal "rail": a single axis with a tick per shape plus the original
   LGD, labels alternating above and below to avoid collision. Then ten label/value facts
   (change, shape, rate, λ, half-life, μ/σ, α/β, credibility cut, observed TermSteps, balance factor).
5. **Model status.** READY or ATTENTION chip, then three checks, each a PASS/WARN/FAIL chip +
   name + detail sentence.
6. **Tail shape parameters.** A three-row table: shape, formula, fitted parameters, derived
   quantity, level at TermStep 1, fit error. The selected row is highlighted.
7. **Six charts** in a two-column grid: LGD by TermStep; LGD to target; RecoveryPct by month
   (log y, with a TermStep spinner); change by TermStep; balance factor; and a comparison
   block reused from the project page.
8. **Tables.** Four tabs — LGD to Target (7 cols × up to 300 rows), Results by TermStep
   (18 cols × up to 70), Fit (3 cols), Parameters used — above a row of export buttons.
9. **Assistant.**

---

## 06 · Assumptions dialog
`screens/06-assumptions-dialog`

The ten-field form inside a wide modal, each field carrying a checkbox that switches it from
"follows the scenario" to "this zip's own value". Two primary actions with different blast
radius (this zip / all zips), which is currently only distinguished by button label.

---

## 07 · Scenario editor
`#/p/{id}/scenario/{sid}` · `screens/07-scenario`

Name and description, then the ten fields in a three-group grid (Data, Tail, Horizon), each
with label, control, help button and a two-line hint. Below: a per-zip overrides table.
Top-right: Save changes, Save and run all zips.

---

## 08 · Members and curves
`#/p/{id}/settings` · `screens/08-settings`

Client applied curves (upload + table + chart), a curve-comparison block (cohort / scenario /
TermStep / basis pickers, a log chart, a cumulative table, a parameter table), a curves
download, project members with role selects, and project rename/delete.

---

## 09 · Help
`#/help` · `screens/09-help`

Long-form reference: three tail shapes, seven concepts, ten assumptions. Each entry is also
reachable as a modal from any `?` button on a form field.

---

## 10 · Users (admin only)
`#/admin` · `screens/10-admin`

Create accounts, reset passwords, deactivate. Plain table.

---

## States that must be designed

Not edge cases — analysts hit all of these weekly.

| State | Where | Currently |
|---|---|---|
| **Busy** | Global | A top progress bar plus a centred panel that blocks input on writes |
| **Toast** | Global | Bottom-right, green or red, auto-dismiss |
| **Not run** | Matrix cell, scenario row | Grey chip |
| **Out of date** | Cell, result page | Amber chip + a banner; Excel export is refused until re-run |
| **Error** | Cell, result page | Red chip with the message truncated to 90 chars |
| **Legacy** | Cell, result page | "Run again" chip; the whole result page is replaced by a notice |
| **ATTENTION** | Status block, matrix cell | Amber chip; one or more checks are WARN or FAIL |
| **Empty** | Everywhere | A muted sentence: no projects / no zips / no scenarios / not run yet |
| **Viewer** | Everywhere | Every mutating control is simply absent |
| **Structure failure** | Upload, zip table | Red text naming the broken vintage, e.g. "vintage 2019-03 skips a month" |
