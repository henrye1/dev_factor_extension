// Help text for every assumption and tail shape. Edit the entries here; the help icons, the
// help panel and the Help page all read from this file.

import { h, openDialog } from "./ui.js";

export const SHAPE_HELP = {
  exp: {
    title: "Exponential decay",
    text: [
      "The tail shape is s(b) = e^(−λb), where b is the month since default. Each month the recovery rate falls by the same proportion, so the tail has a constant half-life of ln 2 ÷ λ months.",
      "λ is fitted on TermStep 1, from the fit start to that row's last credible bucket, by the workbook's LM_FIT macro: a coarse grid over ln λ, then sixty Levenberg–Marquardt steps minimising Σ w × (level × s(b) − RecoveryPct)², each point weighted by b ÷ mean(b) so later months count more. The level is solved exactly at every trial point, so only λ is searched, inside the macro's own range of ln 0.0001 to ln 2.",
      "This is the model's own view of itself. It extends the steep decay seen in the observed data and adds the least recovery of the three shapes. Treat it as the conservative scenario.",
      "Because the fitted tail also replaces the thin observed buckets beyond the credibility cut, a row whose late buckets were noisy but generous can end up with a lower recovery than the risk suite gave it. That is the credibility cut doing its job, not an error.",
    ],
  },
  logn: {
    title: "Log-normal",
    text: [
      "The tail shape is s(b) = (1/b) × exp(−(ln b − μ)² ÷ (2σ²)): the log-normal density in the month number, the same functional form as the client's industry recovery curves. Recoveries rise to a peak at month exp(μ − σ²) and then decay, more slowly than the exponential and with a heavier tail the larger σ is.",
      "μ and ln σ are fitted on the same points and with the same weighted Levenberg–Marquardt search as λ, inside the macro's ranges: μ from −5 to 15 and σ from 0.05 to 8.",
      "Nothing is borrowed from the client except the functional form. The level is scaled to each TermStep's own anchor window like the other two shapes, so the fitted μ and σ can be compared directly with the client's parameters without using the client's curve.",
      "It is the shape the V1 workbook is saved with, and the app's default.",
    ],
  },
  ll: {
    title: "Log-logistic",
    text: [
      "The tail shape is s(b) = (b/α)^(β−1) ÷ (1 + (b/α)^β)². It rises to a peak and then decays as a power of b, so it is the heaviest of the three in the far tail.",
      "ln α and ln β are fitted on the same points and with the same weighted Levenberg–Marquardt search as the other shapes, inside the macro's ranges: α from 1 to 3000 and β from 1 to 20. With β above 1 the peak sits at α × ((β − 1) ÷ (β + 1))^(1/β); at β = 1 the shape decays from month one and there is no interior peak.",
      "It usually sits between the exponential and the log-normal on short horizons and above both on long ones. β often finishes at its lower bound of 1 on thin books, which the Parameters identified check flags.",
    ],
  },
};

export const CONCEPT_HELP = {
  termstep: {
    title: "TermStep and bucket",
    text: [
      "A TermStep is the age of an account at valuation, in months since default. A bucket is a calendar month after default in which cash is collected. An account valued at TermStep ts can only collect in buckets b ≥ ts.",
      "RecoveryPct(ts, b) is the cash collected in bucket b as a share of the balance at TermStep ts. Because the denominator is the balance at ts, the values along a row add up directly to the cumulative recovery.",
    ],
  },
  credible: {
    title: "Last credible bucket and the anchor window",
    text: [
      "For each TermStep row, the last credible bucket is the last bucket whose exposure is at least MinExposure. Observed values are kept up to that bucket; beyond it the fitted tail takes over, replacing thin and noisy observations.",
      "If no bucket in a row reaches MinExposure the row falls back to its last observed bucket, so nothing is lost. The anchor window runs from max(ts, C − W + 1) to the last credible bucket C; the level of the shape is the observed recoveries over that window divided by the shape's own sum over it, so the shape passes through those months on average.",
    ],
  },
  lgd: {
    title: "How LGD is calculated",
    text: [
      "LGD = 1 − the present value of recoveries, as a share of the balance at the TermStep. Each bucket's RecoveryPct is discounted for b months and then divided by v^(ts−1), so the result is stated at the TermStep.",
      "The original LGD is rebuilt from the observed run-off alone and floored the way the risk suite floors it, so it never falls below the previous TermStep's. The extended LGD keeps the observed months to the last credible bucket and adds level × s(b) from there to MaxBucket. It is not floored.",
      "The headline figure on each page is the exposure-weighted average over every TermStep, weighted by the exposure at default E(ts, ts), exactly as the workbook's dashboard tiles are.",
    ],
  },
  applied: {
    title: "Client applied recovery curves",
    text: [
      "The curves the client actually applies can be uploaded under Members and curves, one column per cohort. They are drawn on the results charts as a dashed line for comparison and never enter the calculation.",
      "On upload you state what the monthly rates are a share of. Face value: each month's cash as a share of the balance at default, which is the app's own basis. Outstanding balance: a share of what is still owed at the start of that month; the app converts it by multiplying each rate by the share still outstanding.",
      "On the RecoveryPct chart the curve is rolled forward to the chosen TermStep in the same way the app derives later rows: the rates from that month on, divided by what the curve says is still outstanding. On the LGD charts the implied LGD discounts the rolled-forward curve at the result's rate to the scenario's MaxBucket.",
      "Under Members and curves, the comparison section puts the observed data, our three fitted tails and the client's curve on one chart, on either basis; the cumulative table below it compares our selected tail with the client's curve at fixed horizons.",
    ],
  },
  vintages: {
    title: "The report date and the vintage window",
    text: [
      "runoff_triangle.csv holds the balance of each default vintage (CohortDate) month by month. The app builds the observed triangle from it: for a TermStep and bucket it sums, over the kept vintages still observed at that bucket, the balance at the TermStep and the cash collected in the bucket.",
      "The report month is the month you type, or else the last month in the data, found by adding each vintage's last bucket to its own month and taking the latest result. With 'last N years', the first vintage kept is the report month less N years plus one month: a report month of 2025-12 with 5 years keeps vintages from 2021-01.",
      "A shorter window drops old vintages: fewer vintages, less exposure and a shallower observed triangle, so more of each row is fitted tail, and the Rand credibility cut bites earlier on the smaller book. If the window would start after the newest vintage the run stops and says so.",
    ],
  },
  derived: {
    title: "Derived TermSteps beyond the observed range",
    text: [
      "Each TermStep up to the last observed one (nObs) uses its own LGD from the Results table. Beyond that there is no row of its own, so TermStep 1's cash curve is rolled forward: c(b) is the observed RecoveryPct up to TermStep 1's last credible bucket, then level × s(b) to MaxBucket, and nothing after.",
      "The balance factor BF(ts) = 1 − Σ c(b) for b < ts is the share of TermStep 1's balance still outstanding, and the derived LGD divides the remaining discounted cash by it. The 'own row less derived' column shows how far each observed row is from that one curve, so you can judge the roll-forward before relying on it further out.",
      "If the curve recovers the whole balance before the Target the balance factor reaches zero, the derived rows are undefined, and the Balance factor at target check fails.",
    ],
  },
  checks: {
    title: "The checks and the model status",
    text: [
      "The workbook's dashboard carries nine checks. In the app a problem that makes a run meaningless stops it with a plain message instead, so a result that exists has already passed those. Three remain on every result, because they can flag a run that has finished.",
      "Fit window warns when fewer than five months are fitted (fewer than three stops the run). Parameters identified warns when a fitted parameter finishes at the edge of its search range, so the data does not pin it down. Balance factor at target fails when TermStep 1's curve recovers the whole balance before the Target.",
      "The status is READY when all three pass and ATTENTION otherwise, exactly as on the dashboard.",
    ],
  },
};

export const PARAM_HELP = {
  rate: {
    title: "Discount rate p.a.",
    what: "The annual rate used to discount recoveries, as a fraction (0.1771 means 17.71%). The monthly factor is v = (1 + rate)^(−1/12). Empty means the InterestRate in the zip's debug.json.",
    def: "Empty.",
    effect: "A higher rate discounts late recoveries harder and raises LGD. Use it only to test sensitivity; the rate in the file is the one the risk suite used.",
  },
  vintage_years: {
    title: "Vintage years",
    what: "Which default vintages (CohortDate in runoff_triangle.csv) feed the recovery triangle: all of them, or the last N years before the report date.",
    def: "All vintages.",
    effect: "A shorter window drops old vintages: fewer vintages, less exposure and a shallower observed triangle, so more of each row is fitted tail. The run stops if the window starts after the newest vintage.",
  },
  report_date: {
    title: "Report date",
    what: "The month that 'last N years' counts back from, written YYYY-MM. Empty means the last month in each zip's run-off data.",
    def: "Empty.",
    effect: "Only matters with a 'last N years' vintage window; moving it moves the window by the same amount. It does not truncate the data: a report date earlier than the data still uses every observed bucket.",
  },
  event_type: {
    title: "EventType",
    what: "Which block of runoff_triangle.csv is used. The workbook always takes the first one; the app lets you pick another.",
    def: "The first EventType in the data.",
    effect: "In every zip delivered so far the blocks are identical, so this changes nothing. It exists for files where they differ.",
  },
  min_exposure: {
    title: "MinExposure (credibility cut)",
    what: "A bucket is credible while its exposure is at least this, in Rand. Buckets below it are treated as unobserved and replaced by the fitted tail.",
    def: "R100 million.",
    effect: "Lower it to keep more of the thin observed tail and lean less on the shape; raise it to hand over to the shape sooner. It is the main lever on how much of the noisy late data is trusted. A row with no credible bucket falls back to its last observed bucket.",
  },
  window: {
    title: "Anchor window W (months)",
    what: "How many of the last credible buckets set the level of the tail. The shape is scaled to pass through them on average.",
    def: "12.",
    effect: "Wider is steadier and less sensitive to one odd month; narrower follows the most recent observations. It changes the level of every extended row, not the shape.",
  },
  fit_start: {
    title: "Fit starts at month",
    what: "The first month of TermStep 1 used to fit the three shapes. The fit runs from here to TermStep 1's last credible bucket, over the months where RecoveryPct is above zero.",
    def: "24, past the early hump of fresh collections.",
    effect: "Starting earlier includes the hump and flattens the fitted decay; starting later fits only the tail. Fewer than five points raises the Fit window check; fewer than three stops the run.",
  },
  shape: {
    title: "Tail shape",
    what: "Which tail shape is reported as the selected LGD. All three are always fitted and shown side by side.",
    def: "Log-normal, as the V1 workbook is saved.",
    effect: "Changes the selected columns, the change against the original, the LGD-to-Target table and the Excel exports. See the explanations of each shape for what it assumes.",
    shapes: true,
  },
  max_bucket: {
    title: "Extension horizon (MaxBucket)",
    what: "The last month since default to which every row is extended. Recoveries after it are not counted.",
    def: "420.",
    effect: "Raising it counts more tail recovery and lowers LGD slightly under the heavier shapes (log-normal and log-logistic); the exponential tail is usually spent long before.",
  },
  target_ts: {
    title: "Target TermStep",
    what: "The last TermStep in the LGD table. TermSteps beyond the observed range are derived from TermStep 1's curve rolled forward.",
    def: "300.",
    effect: "Raising it adds derived rows at the end of the table; it does not change any observed row. It cannot be beyond MaxBucket, and a Target so far out that the balance factor reaches zero fails the Balance factor at target check.",
  },
};

function paragraphs(list) {
  return list.map((t) => h("p", null, t));
}

const SHAPE_KEYS = ["exp", "logn", "ll"];

export function helpContent(name) {
  if (PARAM_HELP[name]) {
    const e = PARAM_HELP[name];
    return h("div", null,
      h("p", null, e.what),
      h("dl", { class: "facts help" },
        h("div", null, h("dt", null, "Default"), h("dd", null, e.def))),
      h("h3", null, "What changing it does"),
      h("p", null, e.effect),
      e.shapes ? h("div", null, SHAPE_KEYS.map((k) => h("div", { class: "helplink" },
        h("button", { type: "button", class: "link", onclick: () => openHelp("shape_" + k) }, SHAPE_HELP[k].title)))) : null);
  }
  if (name.startsWith("shape_")) return h("div", null, paragraphs(SHAPE_HELP[name.slice(6)].text));
  if (CONCEPT_HELP[name]) return h("div", null, paragraphs(CONCEPT_HELP[name].text));
  return h("p", null, "No help is written for this item yet.");
}

export function helpTitle(name) {
  if (PARAM_HELP[name]) return PARAM_HELP[name].title;
  if (name.startsWith("shape_")) return SHAPE_HELP[name.slice(6)].title;
  if (CONCEPT_HELP[name]) return CONCEPT_HELP[name].title;
  return name;
}

// Opens the help for one item in a dialog. Works on top of an open edit dialog too.
export function openHelp(name) {
  openDialog({
    title: helpTitle(name),
    body: h("div", { class: "helpbody" }, helpContent(name),
      h("p", { class: "small" }, h("a", { href: "#/help", onclick: () => document.querySelectorAll("dialog").forEach((d) => { d.close(); d.remove(); }) }, "Open the full help page"))),
    actions: [{ label: "Close" }],
  });
}

export function helpButton(name) {
  return h("button", {
    type: "button", class: "help", "aria-label": "Help: " + helpTitle(name), title: "What does this mean?",
    onclick: (ev) => { ev.preventDefault(); ev.stopPropagation(); openHelp(name); },
  }, "?");
}

// The full help page (#/help).
export function helpPage() {
  const section = (title, items, render) => h("section", { class: "block" }, h("h2", null, title), items.map(render));
  const shapes = section("The three tail shapes", SHAPE_KEYS, (k) => h("div", { class: "helpitem", id: "shape_" + k },
    h("h3", null, SHAPE_HELP[k].title), paragraphs(SHAPE_HELP[k].text)));
  const concepts = section("How the calculation works", Object.keys(CONCEPT_HELP), (k) => h("div", { class: "helpitem", id: k },
    h("h3", null, CONCEPT_HELP[k].title), paragraphs(CONCEPT_HELP[k].text)));
  const params = section("Every assumption in a scenario", Object.keys(PARAM_HELP), (k) => h("div", { class: "helpitem", id: k },
    h("h3", null, PARAM_HELP[k].title),
    h("p", null, PARAM_HELP[k].what),
    h("p", null, h("b", null, "Default: "), PARAM_HELP[k].def),
    h("p", null, h("b", null, "Changing it: "), PARAM_HELP[k].effect)));
  return {
    trail: [{ label: "Projects", href: "#/projects" }, { label: "Help" }],
    node: h("div", { class: "page helppage" },
      h("div", { class: "pagehead" }, h("div", null, h("h1", null, "Help"),
        h("div", { class: "sub" }, "What each scenario assumption does, how the three tail shapes differ, and how the LGD is put together. The same text appears behind every ? icon in the app."))),
      shapes, concepts, params),
  };
}
