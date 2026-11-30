# 5. Constraints

Hard limits a redesign must respect. Breaking any of these turns a design job into a rewrite.

## Technical

| | |
|---|---|
| **No framework** | Vanilla ES modules, 12 files, ~2,500 lines. No React, no Vue, no build step, no bundler, no TypeScript. The server ships `static/` as-is |
| **DOM is built in JS** | One `h(tag, attrs, ...children)` helper. `index.html` is a 24-line shell; there are no templates to restyle. A design delivered as HTML/CSS has to be translated into `h()` calls by hand |
| **Charts are hand-rolled SVG** | ~250 lines in `js/chart.js`. No d3, no Chart.js. A design that needs a chart type the helper cannot draw is a build cost — say so explicitly if you want one |
| **Fonts are self-hosted** | 6 woff2 files in `static/fonts/`. No Google Fonts request. A new family means new subset files and a licence check |
| **Routing is hash-based** | `#/p/1/zip/2/3`. No history API, no server-side routes, no nested layouts |
| **One stylesheet** | `app.css`, 326 lines, hand-maintained. No preprocessor, no CSS modules, no Tailwind |
| **Light only** | `color-scheme: light`. There is no dark mode and nobody has asked for one. Adding it is a decision, not an assumption |

## Product

| | |
|---|---|
| **Desktop only** | Office machines, Edge or Chrome, 1440–1920 wide. 900px must not break, but phones are out of scope. No touch targets to design for |
| **Density is a feature** | These users read Excel all day. Whitespace that costs a column is a bad trade |
| **The workbook is the spec** | Column headings, wording and ordering mirror `LGD_Tail_Extension_Slim_Prototype_VBA_V1.xlsm` on purpose, so an analyst can tie a figure back to a cell. Renaming "Last credible bucket" to something friendlier **breaks that contract** — propose it, don't assume it |
| **Scale** | 7 zips × 5–10 scenarios per project. The sample data has 1 × 3; design for the full grid |
| **Audit trail** | Every result carries the exact parameters it was run with, and a stale result is refused for export until re-run. Status must stay visible, not tucked away |
| **Roles** | viewer / editor / owner / admin. The current pattern is to omit controls a role lacks, not disable them |

## Accessibility

Current behaviour, to be matched at least:

- `:focus-visible` 2px accent outline at 2px offset, globally.
- Charts `role="img"` with a text label; the LGD rail has an aria-label listing every mark.
- Tabs use `role="tablist"` / `role="tab"` / `aria-selected`.
- Toasts and the busy panel are `aria-live="polite"`.
- Matrix cells are `tabIndex=0` and activate on Enter.
- Status is never colour alone — PASS/WARN/FAIL and READY/ATTENTION are always spelled out.
  **Keep this.** Red/green alone would fail, and these are provisioning numbers.

## Data shape

See `03-data.md`. In short: log axes are mandatory for recovery rates, tables run to 18
columns and 300 rows, number formats vary per column, Greek glyphs are required, and the four
headline LGDs agree to three decimal places.

## Out of scope

Branding (no bank brand is applied, and none is wanted), marketing pages, onboarding,
mobile, dark mode, internationalisation, and the Excel exports' own layout — those mirror the
workbook and are generated server-side by `xlsxwriter`.
