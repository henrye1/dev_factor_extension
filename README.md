# LGD Tail Extension

A web app that automates the LGD tail extension framework. Upload several risk-suite debug
zips, define scenarios, run them, and view and export the extended LGD for each zip.

It reproduces `LGD_Tail_Extension_Slim_Prototype_VBA_V1.xlsm` step for step: every TermStep's
LGD matches the workbook to at least 8 decimal places. Only `runoff_triangle.csv` and
`debug.json` are read from a zip, as the workbook reads them.

## Run it on this PC

The app only serves pages while it is running. If a browser says the page failed to load,
the app is not running.

- **From the folder:** double-click `start_app.cmd`. A window opens, the app starts, and the
  browser opens on <http://127.0.0.1:8000> by itself. Closing that window stops the app.
- **From VS Code:** Terminal > Run Task > *LGD Tail Extension: start*, then open
  <http://127.0.0.1:8000>.
- **To stop it** wherever it was started: double-click `stop_app.cmd`, or run the task
  *LGD Tail Extension: stop*.

From a terminal the equivalent is:

```powershell
pwsh .\run_local.ps1
```

Which database it uses depends on `.env`:

- **`.env` present** (the current state): the app uses the Supabase project named in it.
  Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `.env`, then change the password.
- **No `.env`**: the app uses a SQLite file and the parsed zips under `.\data`. Sign in as
  `admin@local` with password `change-me-now`, then change the password.

The script creates a Python 3.12 virtual environment in
`%USERPROFILE%\.venvs\dev_factor_extension` if it is missing; it lives outside OneDrive on purpose.

### One zip, no web app

```powershell
python scripts\run_zip.py "debug (11).zip"
python scripts\run_zip.py "debug (11).zip" --shape exp --years 5 --report 2025-12
```

It prints the report month, the vintages used, the status and its three checks, the original
LGD and the LGD under each shape with the selected one marked, and the change in basis points,
then writes the values workbook next to the zip. The options are the ten settings below;
`--help` lists them.

## How it is used

1. **Project.** Create a project, for example "Nutun July 2026". Add members under
   *Members and curves*. Roles: viewer (read and export), editor (upload, edit, run),
   owner (also manage members). An administrator creates user accounts under *Users*.
2. **Zips.** Drop the debug zips on the project page. Each becomes a zip named after its
   `Category1` (VB44, VBALL and so on). The run-off structure is tested on upload.
3. **Scenario.** A scenario is a named set of the twelve Control-sheet settings. It applies to
   every zip. Any zip can be given its own value for any setting under *Per-zip overrides*.
4. **Run.** *Save and run all zips* on the scenario, or *Run all scenarios* on the project.
   A failure on one zip is reported against that zip and does not stop the others.
5. **Results.** The project page shows the exposure-weighted Final LGD for every zip and
   scenario. Select a figure to open that zip: headline LGD under each shape, the model
   status and its checks, the fitted shape parameters, six charts, the Results,
   LGD-to-Target and Fit tables, and the downloads.
6. **Export.** Per zip and scenario: an Excel workbook of values laid out like the workbook
   (Summary, Results, LGD_Target, Fit, Chart_Data, Charts, Obs_R, Obs_E) and a CSV of each
   table. Per project: a summary workbook with one row per zip and scenario, LGD by TermStep
   in long and wide form, scenario deltas against the first scenario, cumulative recovery
   curves next to the client's applied curves, exposure and credibility by TermStep, a chart
   per zip, and one sheet per zip and scenario of marginal recoveries by TermStep for the
   first 120 remaining steps.

There is no formula export: V1 is the formula version of the model. Paste the zip's
`runoff_triangle.csv` into its Runoff_Input sheet.

### Settings

One setting for each input on the workbook's Control sheet. The workbook's two vintage inputs
(the dropdown and the number of years) are one setting here: leave it blank for all vintages.

| Control sheet | Setting | Default | Meaning |
|---|---|---|---|
| Discount rate (p.a.) | `rate` | empty | Annual rate for discounting; empty = `InterestRate` in `debug.json`. The monthly factor is v = (1 + rate)^(−1/12) |
| Vintages; Years | `vintage_years` | empty | Keep vintages from the report month less N years plus one month; empty = all vintages |
| Report date | `report_date` | empty | Report month (YYYY-MM); empty = the last month in the zip's run-off data |
| Credibility cut, MinExposure (R) | `min_exposure` | R100m | A bucket is credible while its exposure is at least this, in Rand |
| Anchor window (months) | `window` | 12 | The last W credible buckets set the level of the tail |
| Fit starts at month | `fit_start` | 24 | First month of TermStep 1 used to fit the shapes |
| Extension horizon, MaxBucket | `max_bucket` | 420 | Recoveries are counted to this month since default |
| Target TermStep | `target_ts` | 300 | LGD is produced for TermStep 1 to this; it cannot be beyond MaxBucket |
| Tail shape | `shape` | `logn` | `exp` exponential, `logn` log-normal, `ll` log-logistic |
| Hand-over: full credibility at | `cred_pct` | 0.10 | An own row is fully credible once its exposure is this share of TermStep 1's; thinner rows blend towards the derived LGD |
| Hand-over: ramp length | `ramp` | 12 | The own rows blend into the derived LGD over this many TermSteps before the last own row |
| (not on the workbook) | `event_type` | empty | EventType in the run-off data; empty = the first one, which is what the workbook always uses |

A scenario holds these twelve. A per-zip override inside a scenario can set any of them
differently for one zip, which is how zips are compared side by side.

### The hand-over fix

Each TermStep up to the Target takes its LGD from its own row while one is observed, and from
TermStep 1's curve rolled forward beyond. Left alone, the curve jumps or dips where the own rows
hand over to the derived rows. The fix, as on the workbook's LGD_Target columns I to S:

1. Credibility weight = min(1, sqrt(E(ts) / (`cred_pct` x E(1)))), and 0 for a row with no exposure.
2. Ramp weight = min(1, (OwnN - ts) / `ramp`), and 0 from the last own row OwnN onwards.
3. Blended LGD = w x own + (1 - w) x derived, where w is the lower of the two weights.
4. LGD FINAL = an exposure-weighted isotonic (never-falling) fit of the blended LGD. Derived rows
   carry weight 1e30, so they stay put and the own rows move to meet them.

The headline **Final LGD** is LGD FINAL weighted by exposure over the own rows within the Target,
and **Change** is Final less Original. `lgd_selected` is still the selected shape before the fix.
Results computed before the fix are marked out of date at start-up: run all once per project.

### The three tail shapes

All three are fitted to the zip's own data on the same points — TermStep 1 from the fit start
to its last credible bucket, where RecoveryPct is above zero — and each TermStep is levelled on
its own anchor window. Nothing is taken from the client.

| Shape | s(b) | Searched on | Range |
|---|---|---|---|
| Exponential | e^(−λb) | ln λ | ln 0.0001 to ln 2 |
| Log-normal | (1/b)·exp(−(ln b − μ)²/(2σ²)) | μ and ln σ | μ −5 to 15; σ 0.05 to 8 |
| Log-logistic | (b/α)^(β−1) / (1 + (b/α)^β)² | ln α and ln β | α 1 to 3000; β 1 to 20 |

**The fit** is the workbook's `LM_FIT` macro, step for step (`hazard_ext/engine/fit.py`, pure
numpy): each point weighted by b ÷ mean(b) so later months count more, a coarse grid for the
starting point, then 60 Levenberg–Marquardt steps minimising Σ w × (level × s(b) − R)² with the
level solved exactly at every trial point, inside the ranges above. A parameter that finishes on
the edge of its range is reported as not identified by the data (the workbook's BoundNote).
Fewer than three points stops the run.

### Report date and vintage window

Each zip's `runoff_triangle.csv` holds the balance of every default vintage (CohortDate) by
month since default. The app builds the observed triangle from it: for a TermStep and bucket it
sums, over the kept vintages still observed at that bucket, the balance at the TermStep and the
cash collected in the bucket.

The report month is the one typed on the scenario, or else the last month in the data, found by
adding each vintage's last bucket to its own month and taking the latest result. With "last N
years" the first vintage kept is the report month less N years plus one month: a report month of
2025-12 with 5 years keeps vintages from 2021-01. If the window would start after the newest
vintage the run stops and says so. The report date moves the vintage window only; it does not
truncate the data. The method is written up for model validation in
`docs/LGD_Tail_Extension_Model_Validation_Documentation.pdf`.

### The checks and the model status

The workbook's dashboard carries nine checks. Here a problem that makes a run meaningless stops
it with a plain message instead, so a result that exists has already passed those. Three remain
on every result, as on the dashboard:

| Check | When it is not PASS |
|---|---|
| Fit window | WARN below 5 months fitted (below 3 stops the run) |
| Parameters identified | WARN when a parameter finishes at the edge of its search range |
| Balance factor at target | FAIL when TermStep 1's curve recovers the whole balance before the Target |

The status is READY when all three pass and ATTENTION otherwise.

### Where the app deliberately differs from the workbook

All four only show at the edges and never change a normal run.

1. **No size limits.** The workbook holds 150 vintages, 361 months and 600 buckets.
2. **Problems stop the run.** A broken run-off triangle, an empty vintage window, a Target
   beyond MaxBucket, or fewer than three months to fit stop the run with a message. The
   workbook shows FAIL or `#N/A` and carries on.
3. **Credibility cut of zero.** With MinExposure at 0 the workbook counts credible buckets to
   the edge of its 361 columns; the app counts to the last observed bucket. At any positive cut
   they are identical.
4. **Row order.** The app does not need the run-off rows sorted; the workbook's row check
   relies on the file's order.

### Client applied recovery curves

Under *Members and curves* a second upload takes the curves the client actually applies, in the
same layout (a month column, then one column per cohort label). On upload you say whether the
monthly rates are a share of the balance at default (face value) or of the balance still
outstanding each month; the app converts the latter to the face basis. Each zip is matched to the
curve whose label equals its category. The results charts then show a dashed "Client applied"
line: on the RecoveryPct chart the curve rolled forward to the chosen TermStep, and on the LGD
charts the LGD it implies at the result's discount rate. Applied curves never enter the
calculation and never mark results out of date. The same page has a comparison section: pick a
cohort, scenario and TermStep to see the observed data, our three fitted tails and the client's
curve on one chart, on either the face-value or the outstanding-balance basis, with a cumulative
recovery table. Below it, "Download curves" produces one workbook per scenario with final LGD by
TermStep for every cohort, each cohort's marginal recovery curve on both bases next to the
client's applied curve, cumulative recovery, and a sheet per cohort of marginal recoveries by
TermStep for the first 120 remaining steps.

### The assistant

With `ANTHROPIC_API_KEY` set in `.env`, an "Assistant" button appears on the project and results
pages. Type an instruction such as "set MaxBucket to 480 on the Log-normal scenario" or "give
VB44 an anchor window of 24", or a question such as "what is the LGD for VB44 at TermStep 60".
The assistant reads the project's state and results through the app's own API and, for any
change, shows a proposal with the old and new values. Nothing changes until you confirm; the
confirmation goes through the ordinary scenario and override endpoints with your own role, and
then reruns. Viewers can ask but not change. Every instruction, reply and proposal is kept in the
project's assistant log (`GET /api/projects/{id}/agent/log`). The model is set by `AGENT_MODEL`;
an instruction costs about a cent or two.

### Upgrading from the earlier model

The app was brought in line with the V1 workbook on 20 November 2026. A start-up migration
(`migrate_slim` in `hazard_ext/web/runner.py`) runs by itself, is safe to repeat, and:

- turns the old `method` into `shape` (1 → `exp`, 3 → `logn`; the power law, 2, is gone and
  falls back to the default shape);
- drops a MinExposure stated as a percentage, so the Rand default applies;
- removes every retired setting from scenarios and per-zip overrides;
- marks every result computed by the old model as out of date.

After deploying, press *Run all* once per project. Check any scenario that used a percentage
MinExposure or a "Vintages from" month: both are gone and the scenario's meaning has changed.
A zip uploaded before 9 October 2026 was stored without its run-off triangle and asks to be
uploaded again; dropping the same zip on the project replaces it in place, keeping its id, name,
per-zip values and results.

## Hosting: Supabase and a container host

The app is one container. Supabase supplies Postgres and, optionally, Storage. Sign-in is
built into the app; Supabase Auth is not used.

### 1. Supabase

The Supabase project `dev_factor_extension` (ref `eqknozafzvnrxecuxirr`, London) was set up on
2 October 2026 with the script below, and `.env` in this folder points at it.

```powershell
supabase link --project-ref <ref>          # once per folder; the CLI must be signed in
python scripts/supabase_setup.py --admin-email you@example.com
```

The script uses the Supabase CLI, so it needs no database password from you. It:

1. applies `migrations/001_init.sql`: the private schema `hazard`, nine tables, row-level
   security on every table;
2. creates the database role `hazard_app` with a generated password. Only a SCRAM verifier is
   sent to the database; the password is written to `.env` and nowhere else;
3. applies `migrations/002_app_role.sql`: `hazard_app` may read and write rows in `hazard`
   and nothing else. It cannot change tables and has no rights on any other schema. One
   policy per table admits `hazard_app`; the API roles `anon` and `authenticated` have none;
4. writes `.env`: the session-pooler connection string, a session secret, and the first
   administrator. The administrator's first password is `ADMIN_PASSWORD` in `.env`.

Run it again with `--rotate` to replace the database password. Later schema changes go in a
new file under `migrations/` and are applied with
`supabase db query --linked -f migrations/<file>.sql`. `AUTO_CREATE_SCHEMA` is `false` because
the app role is not allowed to create tables.

**Do not add `hazard` to the exposed schemas** of the Data API (dashboard: API settings).

Parsed zips are kept in the table `hazard.blobs` (`STORAGE_BACKEND=db`), about 0.2 to 2 MB
per zip. To use Supabase Storage instead, create a **private** bucket (default name
`hazard-data`) and set `STORAGE_BACKEND=supabase`, `SUPABASE_URL` and `SUPABASE_SERVICE_KEY`
(a secret key or the legacy service_role key; it stays on the server).

To check a running app end to end against whatever `.env` points at:

```powershell
python scripts/smoke_test.py http://127.0.0.1:8000
```

### 2. App host

Any host that runs a Docker container (Azure Container Apps, Render, Fly.io, Railway).
Requirements: request bodies up to about 100 MB (the largest zip is 44 MB), about 1 GB of
memory, HTTPS, and **one instance** (the sign-in throttle and the dataset cache are held in
the process).

```bash
docker build -t lgd-tail-extension .
docker run -p 8000:8000 --env-file .env lgd-tail-extension
```

#### Render

`render.yaml` is a Render Blueprint for one Docker web service (Frankfurt, standard plan, one
instance, health check `/api/health`). In Render: *New > Blueprint*, choose this repository,
then fill in the values it asks for:

- `DATABASE_URL`: the Supabase **session pooler** string for `hazard_app` (Render has no IPv6,
  so the direct connection fails with `getaddrinfo failed`). The same string as in `.env`.
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`: leave empty when the database already has users.
- `ANTHROPIC_API_KEY`: optional.

`SESSION_SECRET` is generated by Render. Zips are kept in the database (`STORAGE_BACKEND=db`)
because Render's disk is wiped on each deploy. `AUTO_CREATE_SCHEMA=false`: `hazard_app` cannot
create tables, so apply new files in `migrations/` in the Supabase SQL editor before deploying
code that needs them. Every push to `main` deploys.

Environment variables are listed in `.env.example`. For a hosted deployment set at least
`DATABASE_URL`, `STORAGE_BACKEND`, `SESSION_SECRET`, `COOKIE_SECURE=true`, `ADMIN_EMAIL` and
`ADMIN_PASSWORD`. The first administrator is created once, when no user exists. On Postgres
the app refuses to start unless `SESSION_SECRET` is at least 32 characters.

### Security behaviour

- Passwords are hashed with argon2id. The session cookie is signed, HttpOnly and SameSite=Lax.
  Signing out, changing a password, an administrator's reset and deactivation each end every
  session of that user.
- Sign-in is limited to 8 failures per account and 40 per address in 15 minutes.
- A user who is not a member of a project gets "not found" for everything in it.
- Uploads are refused before the body is read when the user is not signed in or the request
  is over `MAX_UPLOAD_MB`. A zip's `runoff_triangle.csv` may be at most 600 MB uncompressed,
  and the run-off structure test (StructOK) refuses a triangle with gaps, negative balances,
  a vintage that does not start at bucket 0 or one that comes back from zero.
- Names typed by users are written to Excel as text, never as formulas.
- Excel exports of a result that is out of date are refused until the scenario is run again.

### What has and has not been tested

Tested: the engine against V1, recalculated in LibreOffice with its `LM_FIT` macro running —
the seven sign-off scenarios and every TermStep of zip 11, all within 1e-8; the fit on curves
with known answers; the report date and vintage window; broken and malicious files; 60 random
settings; the API on SQLite; the exports cell by cell; the start-up migration; sign-in
security; the assistant; and the front end driven in Edge through the whole flow.

Not tested: Supabase Storage against a real bucket (its requests are tested against a stub)
and the Docker build, because Docker was not running. From South Africa each request to the
London database takes one to two seconds; hosting the app in or near London removes that.

## Development

```powershell
$py = "$env:USERPROFILE\.venvs\dev_factor_extension\Scripts\python.exe"
& $py -m pip install -r requirements-dev.txt
& $py -m pytest -q                      # 195 tests; they need "debug (11).zip" and "debug (44).zip" in this folder
```

| Path | Purpose |
|---|---|
| `hazard_ext/engine/` | Zip parser and run-off structure test (`parse.py`), the ten settings (`params.py`), the workbook's LM fit (`fit.py`), applied-curve helpers, the calculation one function per sheet (`core.py`). No web or database code |
| `hazard_ext/export/` | Values workbook, CSV, per-scenario results, summary and curves |
| `hazard_ext/web/` | FastAPI app: settings, models, security, storage, routers, static front end |
| `migrations/001_init.sql` | Postgres schema, generated by `scripts/make_migration.py` |
| `migrations/002_app_role.sql` | Rights and policies for the app's database role |
| `migrations/003_applied_curves.sql` | Adds the kind and basis columns for applied curves (applied 3 October 2026) |
| `migrations/004_agent_log.sql` | The assistant's log table (applied 3 October 2026) |
| `migrations/005_three_methods.sql` | Optional: the one-off clean-up for the earlier switch to log-normal; the app also does it at start-up |
| `tests/golden/workbook_v1.json` | V1's own figures: the seven sign-off scenarios and every TermStep of zip 11 |
| `scripts/run_zip.py` | Runs one zip from the command line and writes its values workbook |
| `scripts/browser_walkthrough.py` | Drives the running app in Edge through the whole flow with the seven zips |
| `scripts/supabase_setup.py` | Sets up the linked Supabase project and writes `.env` |
| `scripts/smoke_test.py` | Checks a running app end to end through its API, then cleans up |
| `docs/superpowers/` | Design specs (2 October: the app; 9 October: three methods and vintage windows) and the implementation plan |
| `docs/*.docx` | **Superseded.** The two scenario-selector manuals describe the methods, overrides, floor and horizons that were removed on 20 November 2026. The Help page in the app (`#/help`) is the current text |
| `docs/LGD_Tail_Extension_Model_Validation_Documentation.pdf` | The method written up for model validation (20 October): stages, design choices, reconciliation to the validation workbook |

Fonts: Source Sans 3, SIL Open Font License (`hazard_ext/web/static/fonts/OFL.txt`), self-hosted.
Nothing is fetched from a CDN: the app runs under `default-src 'self'`, and the icons are
inline SVG in `hazard_ext/web/static/js/icons.js` rather than an icon font.
