# LGD Tail Extension — design brief

Everything a designer needs to redesign this app without reading the source. Assembled
30 November 2026, against the app as it stands on branch `feature/slim-v1`.

## What is in here

| File | What it answers |
|---|---|
| `01-product.md` | What the app is for, who uses it, the decision it supports, the vocabulary |
| `02-screens.md` | Every screen, block by block, with its states |
| `03-data.md` | Every number shown: name, format, realistic range, how it can go wrong |
| `04-current-system.md` | The design system as built: tokens, type, colour, components |
| `05-constraints.md` | What a redesign must not break (tech, accessibility, data shape) |
| `06-problems.md` | The specific problems worth solving, with evidence |
| `screens/` | Screenshots of all 11 views at 1500px and 900px, 2× pixel density |
| `data/` | Real API payloads and exported tables from a live run |

## How to use it

Feed `01` through `06` as the brief and `screens/` as the current state. Draw against the
real numbers in `data/`, not invented ones — the shape of this data is the hard part of the
problem (see `03-data.md`). The sample project is one zip under three scenarios; in
production a project holds **seven zips and five to ten scenarios**, so every layout must
survive a 7 × 10 grid.

## The one-paragraph version

Credit-risk analysts at a bank load a loss triangle exported from the risk suite, choose ten
modelling assumptions, and get back a Loss Given Default curve that extends past the end of
the observed data. The app is a challenger model: it must reproduce a specific Excel workbook
to eight decimal places, and its job is to make the analyst **trust the number** — so the
screens are about showing the working, not hiding it. It is an internal analyst tool, used on
a desktop, by perhaps a dozen people, for work that gets audited.
