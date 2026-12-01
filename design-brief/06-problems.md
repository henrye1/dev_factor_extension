# 6. The problems worth solving

Ranked by how much they cost an analyst. Each is something observed in the running app, with
the screenshot that shows it. Treat these as the brief; `04-current-system.md` lists what to
leave alone.

---

## P1 — The result page is a 3,000px scroll with no summit
`screens/03-result--desktop`

Nine stacked blocks: header, notices, assumptions, headline rail, model status, shape
parameters, six charts, four tabbed tables, assistant. The analyst's actual question —
*"what is the number, and can I trust it?"* — is answered by two blocks (headline, status)
that sit 800px apart with a ten-item fact list between them.

**Design for:** a reader who arrives, answers that question in one screen, and then descends
into the working deliberately. Consider whether status belongs *above* the headline rather
than below it, and whether the six charts and four tables want progressive disclosure rather
than a flat stack.

---

## P2 — Four numbers that agree to three decimal places
`screens/03-result--desktop`, top of the headline block

```
Original 0.9859149   Exponential 0.9858540   Log-normal 0.9858954   Log-logistic 0.9858840
```

The whole deliverable is the fourth decimal. The current rail is a sound answer — one axis,
auto-scaled to the spread, tick per shape, labels alternating above and below to dodge each
other. But with four to six marks the labels crowd, and the axis has no scale annotation, so
you cannot tell whether the spread you are looking at is 6 basis points or 600.

**Design for:** magnitude *and* spread legible at once. Basis points may serve better than
decimals (−0.6bp reads; −0.0000609 does not).

---

## P3 — ATTENTION has to mean "weaker number", not "error"
`screens/03-result--desktop`, Model status block

A result whose μ and β finished on their search bounds is still a usable number — but it is a
less identified one, and a validator must notice. Today it is an amber chip in a block below
the headline, and a small chip in the matrix cell. Both are easy to scroll past; neither
connects to *which* parameter is weak, even though the engine names them (`on_bound: "μ β"`).

**Design for:** a status that travels with the number wherever it appears, degrades the
number's visual confidence, and points at the parameter responsible.

---

## P4 — The matrix is designed for 1 × 3 and shipped for 7 × 10
`screens/02-project--desktop`

Each cell carries three lines plus up to three chips plus a vintage badge. At the sample's
one row that is comfortable. At seven zips by ten scenarios — the real working size — it is
roughly 70 cells of four-line content, and the cell is also the primary navigation target.

**Design for:** the full grid. What is the minimum a cell needs to support *scan → compare →
drill*? Does the secondary detail belong on hover, in a side panel, or in a denser glyph?

---

## P5 — An 18-column table with three triplets of near-identical columns
`screens/04-result-results-tab--desktop`, `data/table-results.csv`

Results by TermStep runs `level_exp / level_logn / level_ll`, then `lgd_exp / lgd_logn /
lgd_ll`, then `lgd_selected`, which duplicates whichever of the three is selected. Plus
`lgd_orig_unfloored` next to `lgd_orig`. Six of the eighteen columns are "the same quantity
under a different shape", and nothing in the table's structure says so. There is no sort, no
sticky first column, and no column grouping.

**Design for:** column groups that make the triplets legible as triplets, a frozen TermStep
column, and a way to collapse the shapes you are not using.

---

## P6 — Six line charts that look like each other
`screens/03-result--desktop`, charts grid

LGD by TermStep, LGD to target, RecoveryPct by month, change by TermStep, balance factor, and
a comparison block — all rendered as the same blue-green-orange line chart in a 2-up grid.
Only the title separates them, and two of them (LGD by TermStep, LGD to target) are nearly
identical curves at the same scale. Three are near-flat lines at the top of their range,
which wastes most of the plot area.

**Design for:** visual differentiation by role, not just by title. Some of these may be
sparklines or small multiples rather than full charts; the near-flat ones may want a zeroed
or difference axis.

---

## P7 — Two primary actions with very different blast radius
`screens/06-assumptions-dialog--desktop`

The dialog offers **Save for this zip and run** and **Save for all zips and run**. One changes
one result; the other rewrites the scenario for every zip in the project. They are
distinguished only by their labels, and the wider-reaching one sits first.

**Design for:** consequence visible before the click.

---

## P8 — Tables collapse badly below ~1100px
`screens/02-project--narrow`, `screens/07-scenario--narrow`

At 900px the Zips table wraps "Last month in the data" onto four lines, the LGD window date
range onto four more, and stacks Run/Copy/Delete vertically, tripling the row height. Desktop
is the only supported target, but 900px is a real laptop width and a half-width window is a
real habit.

**Design for:** a defined behaviour below ~1100px — priority columns, horizontal scroll with
a frozen first column, or a row that reflows deliberately rather than by accident.

---

## P9 — The scenario form's group headings float
`screens/07-scenario--desktop`

The ten fields sit in a four-column grid under three group headings (Data, Tail, Horizon).
Because each field's hint is one to three lines, the grid rows are unequal, and the "Horizon"
heading lands beside the tail of the MinExposure hint instead of cleanly above its own group.

**Design for:** groups that read as groups at every field count.

---

## P10 — Two sources of truth for the series palette
`app.css` `--s-*` vs `COLORS` in `js/chart.js`

The stylesheet still declares `--s-pow` (power law, removed from the model) and `--s-cli`,
while the charts read their own object. Any redesign should collapse these to one definition
that both the CSS and the chart helper consume.

---

## Also worth a look

- **The ten-item fact list** under the headline rail is a flat `dl` where some items are
  inputs (credibility cut), some are outputs (λ, half-life) and some are diagnostics (balance
  factor). They read as equals and are not.
- **Chip vocabulary.** A matrix cell can carry *not run*, *out of date*, *error*, *ATTENTION*,
  *overridden* and a vintage badge — six states in one small box.
- **Assumptions block vs scenario form** show the same ten values in two different layouts.
- **Charts are `role="img"` with only a title as the label** — the underlying numbers are not
  reachable without the table.
- **Empty states** are a single muted sentence everywhere; the first-run path (no projects →
  no zips → no scenarios) is three of them in a row.

---

## What success looks like

An analyst opens a result and, without scrolling, knows the LGD, how far it moved, which
shape produced it, and whether to trust it. Then the working is there, in the order they
would ask for it, and the tables still carry every figure that ties back to the workbook.
Density stays. Colour discipline stays. Nothing gets friendlier at the cost of being exact.
