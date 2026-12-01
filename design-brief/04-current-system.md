# 4. The system as built

The current design is deliberate, not accidental — its own stylesheet opens with *"analyst
workbench. One family (IBM Plex Sans) with tabular figures; the condensed cut carries long
table headings. Colour is spent only on series identity and status."* Treat it as a starting
position to argue with, not a mess to clear.

Source: `hazard_ext/web/static/app.css` (326 lines, no framework, no build step).

## Tokens, verbatim

```css
--paper:       #f3f5f8   page ground
--surface:     #ffffff   blocks, inputs
--ink:         #14213d   primary text, top bar, "final" series
--ink-2:       #4d5a75   secondary text, table headings
--ink-3:       #7b869c   tertiary
--rule:        #d7dde8   hairlines
--rule-strong: #b4bdcc   input and button borders
--accent:      #1b4f8a   links, primary button, focus ring
--accent-wash: #e8f0f9   selected row
--good:        #1a7f4b
--warn-bg:     #fff3d1   --warn-ink: #7a4b00
--bad:         #b3261e   --bad-bg:   #fde8e6

--s-exp:  #2a78d6   --s-pow: #eb6834   --s-cli: #1baf7a
--s-file: #7b869c   --s-final: #14213d
```

> ⚠️ The `--s-*` series tokens are **stale**. The real chart palette lives in `COLORS` in
> `js/chart.js` and is now `exp #2a78d6`, `logn #1baf7a`, `ll #eb6834`, `file #7b869c`,
> `final #14213d`, plus a scenario ramp of 8. `--s-pow` and `--s-cli` are dead. Unifying
> these into one source of truth is a small, worthwhile job for the redesign.

## Type

- **IBM Plex Sans**, self-hosted woff2, weights 400/500/600, plus a Greek subset (λ μ σ α β).
- **IBM Plex Sans Condensed 500** for table headings only, so 18-column tables stay readable.
- Base `font-size: 14px` on `html`; everything else in rem.
- `font-variant-numeric: tabular-nums` on `body` — non-negotiable for the tables.
- Scale: h1 1.7rem/600 (−0.01em), h2 1.15rem/600, h3 1rem/600, body 1rem, `.small` 0.87rem,
  table heading 0.93rem. Line height 1.45. Paragraphs capped at `78ch`.
- Licence: SIL OFL, `static/fonts/OFL.txt`.

## Components in use

| Component | Notes |
|---|---|
| **Top bar** | 46px, `--ink`, brand + breadcrumb + account |
| **Block** | White card, 3px radius, hairline border, heading row with right-aligned actions |
| **Page head** | h1 + stacked `.sub` lines, actions right |
| **Button** | 3px radius, `.38rem .8rem`, 500 weight. Variants: default, `.primary` (accent fill), `.danger` (red text, pink border), `.link` |
| **Field** | Block label, full-width control, `.hint` below at 0.87rem |
| **Table** | Sticky condensed heading on `#eef1f6`, hairline rows, hover tint, `max-height: 560px` and `overflow:auto` unless `.plain`. `td.sel` bold + tinted; `tr.derived` muted |
| **Chip** | 10px pill. Variants: plain, `ok`, `stale`, `error`, `ready`, `attention` |
| **Check row** | `3.4rem / 14rem / 1fr` grid: PASS–WARN–FAIL square chip, name, detail. Collapses to two columns under 700px |
| **Rail** | The headline LGD axis with collision-avoiding labels |
| **Tabs** | `role="tablist"` of buttons over one panel |
| **Chart** | Hand-rolled SVG line chart: title, subtitle, optional control slot, clickable legend, log or linear y, reference lines, hover tooltip, dots. Options: `title subtitle xLabel yLog yFmt tipFmt refs control series[{name,color,pts,dash,dots,width}]` |
| **Dialog** | `<dialog>`, optional `wide`, title, body, action row; actions may return true to stay open |
| **Toast** | Bottom-right, `bad` variant |
| **Busy** | Top bar + centred blocking panel on writes, non-blocking on reads |
| **Dropzone** | Dashed, drag or click, per-file result list |
| **Help button** | Small `?` next to every field label; opens a modal, stacks over an open dialog |

## What is good and should survive

1. **Tabular figures everywhere.** Columns of LGD line up to the decimal.
2. **The condensed heading face.** It is what makes an 18-column table legible.
3. **Colour discipline.** Hue carries series identity and status only. Nothing is coloured
   for decoration.
4. **The rail.** The right answer to four near-identical numbers (`03-data.md`).
5. **Help on every single field.** A model this fiddly needs it, and it is genuinely complete.
6. **Keyboard reachability.** Focus ring is a 2px accent outline at 2px offset; matrix cells
   are tabbable and respond to Enter; charts are `role="img"` with a label.
7. **Density.** It fits a lot on screen without feeling cramped. Do not let a redesign halve
   the information per screen.
