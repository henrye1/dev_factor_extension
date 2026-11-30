# 1. The product

## The job

A bank's risk suite reports **LGD** (Loss Given Default) — the share of a defaulted balance
the bank never recovers. It computes LGD only from recoveries it has actually observed. On a
book where defaults are recent, the observation window is short, so recoveries that will
arrive in years 6–35 are counted as zero and LGD comes out too high.

This app fits a decay curve to the observed recoveries, extends it to month 420, and reports
the LGD that results. The difference between the two is the number the business cares about.

**It is a challenger model.** A slim Excel workbook (`LGD_Tail_Extension_Slim_Prototype_VBA_V1.xlsm`)
is the specification; the app reproduces it to at least 8 decimal places. That constraint is
why the UI exposes so much intermediate working: an analyst has to be able to tie any figure
on screen back to a cell in that workbook, and a model validator has to be able to audit it.

## Who uses it

| | |
|---|---|
| **Who** | Credit-risk analysts and model validators at a South African bank |
| **How many** | Roughly a dozen, one team |
| **Where** | Desktop, in the office. Edge or Chrome. No phones, no tablets |
| **Expertise** | High. They read Excel models all day and know every term below |
| **Session** | 20 minutes to two hours. Load, try assumptions, compare, export to Excel, write it up |
| **Stakes** | The output feeds IFRS 9 provisioning. It is audited. Being wrong is expensive |
| **Roles** | *viewer* (read and export), *editor* (upload, edit, run), *owner* (also manage members), plus a site *administrator* who creates accounts |

## What they actually do, in order

1. Drop seven "debug zips" (one per portfolio segment) onto a project.
2. Create a **scenario** — a named set of the ten assumptions.
3. Run it across all seven zips at once.
4. Read the headline LGD per zip, check the status, look at the curve.
5. Change one assumption, run again, compare side by side.
6. Give one zip its own value for one assumption (a *per-zip override*) when it behaves differently.
7. Export to Excel and write up the result.

Step 5 is the loop they spend most of their time in. Step 4 is where trust is won or lost.

## Vocabulary

A designer needs these seven. Everything else on screen is a derivative.

| Term | Meaning | Shown as |
|---|---|---|
| **TermStep** | How many months an account has been in default when you value it. TermStep 1 is the first month | An integer, 1 to 300+. Both a table row and a chart x-axis |
| **Bucket / month** | A month after default in which cash is collected. An account at TermStep 12 can only collect from bucket 12 on | An integer, 1 to 420 |
| **RecoveryPct** | Cash collected in a bucket as a share of the balance at that TermStep | A tiny decimal: 0.10 early, 1e-5 late. Always drawn on a log axis |
| **Last credible bucket** | The last month with enough exposure behind it to be trusted. Past it, observed data is replaced by the fitted curve | An integer; the hinge of the whole model. Drawn as a vertical reference line |
| **Anchor window** | The last 12 credible months. Their observed recoveries set the *level* the fitted shape is scaled to | A span of months |
| **Tail shape** | One of three curves fitted to the data: exponential, log-normal, log-logistic. All three are always fitted; one is *selected* | A choice of three, consistently colour-coded |
| **Vintage** | A month in which a batch of accounts defaulted. A scenario can keep only the last N years of them | A month, `2021-07` |

Two more that appear constantly:

- **Original LGD** — what the risk suite gets with no extension. The baseline.
- **Change** — selected LGD minus original. Usually **negative and very small**: −0.0001 to −0.02. See `03-data.md`; this is the single hardest display problem in the app.

## The tone it should strike

An instrument, not a dashboard. The current build describes itself in its own stylesheet as an
"analyst workbench", and that is the right instinct: dense, quiet, high-information, colour
spent only on identity and status. It should feel closer to a Bloomberg terminal or a good
scientific plotting tool than to a SaaS analytics product. No hero numbers in 72pt, no
gradient cards, no celebratory green.

What it must never do is look more confident than the model is. A result with a parameter
sitting on its search bound is a weaker number than one without, and the design has to carry
that difference.
