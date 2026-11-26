// Results for one zip under one scenario.

import { api } from "./api.js";
import { h, clear, toast, reportError, fmt, dataTable, tabs, columnsToRows, blank, openDialog, checkChip } from "./ui.js";
import { lineChart, COLORS } from "./chart.js";
import { FIELDS, fieldSet, fieldText, paramForm } from "./params.js";
import { helpButton } from "./help.js";
import { compareBlock } from "./compare.js";
import { assistantEnabled, assistantPanel } from "./assistant.js";

const SHAPES = [
  { key: "lgd_exp", name: "Exponential", color: COLORS.exp, shape: "exp" },
  { key: "lgd_logn", name: "Log-normal", color: COLORS.logn, shape: "logn" },
  { key: "lgd_ll", name: "Log-logistic", color: COLORS.ll, shape: "ll" },
];

function rail(avg, shape) {
  // Where each tail shape puts the exposure-weighted LGD, against the original LGD.
  const marks = [{ name: "Original", v: avg.lgd_orig, color: COLORS.file }];
  for (const s of SHAPES) if (avg[s.key] !== null) marks.push({ name: s.name, v: avg[s.key], color: s.color, selected: s.shape === shape });
  const vals = marks.map((m) => m.v);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.18, 0.002);
  lo -= pad; hi += pad;
  const el = h("div", { class: "rail", role: "img",
    "aria-label": marks.map((m) => `${m.name} ${m.v.toFixed(4)}`).join(", ") });
  el.append(h("div", { class: "axis" }));
  marks.sort((a, b) => a.v - b.v);
  marks.forEach((m, i) => { m.at = ((m.v - lo) / (hi - lo)) * 100; m.label = m.at; m.row = i % 2 ? "down" : "up"; });
  // ticks sit at the true value; labels in the same row are pushed apart so they stay readable
  for (const row of ["up", "down"]) {
    const group = marks.filter((m) => m.row === row);
    const gap = 17;
    for (let i = 1; i < group.length; i++) if (group[i].label - group[i - 1].label < gap) group[i].label = group[i - 1].label + gap;
    const over = group.length ? group[group.length - 1].label - 94 : 0;
    if (over > 0) group.forEach((m) => { m.label -= over; });
    for (let i = group.length - 2; i >= 0; i--) if (group[i + 1].label - group[i].label < gap) group[i].label = group[i + 1].label - gap;
  }
  for (const m of marks) {
    const tick = h("div", { class: "tick" });
    tick.style.left = m.at + "%";
    tick.style.background = m.color;
    const key = h("i");
    const k = h("span", { class: "k" }, key, m.name + (m.selected ? " (selected)" : ""));
    key.style.color = m.color;
    const mark = h("div", { class: `mark ${m.row}` + (m.selected ? " selected" : "") },
      m.row === "down" ? [k, h("span", { class: "v" }, m.v.toFixed(4))] : [h("span", { class: "v" }, m.v.toFixed(4)), k]);
    mark.style.left = `clamp(70px, ${m.label}%, calc(100% - 70px))`;
    el.append(tick, mark);
  }
  return el;
}

// A download link that fetches under the busy panel instead of navigating, so a slow workbook
// cannot be requested twice.
const dl = (label) => (ev) => { ev.preventDefault(); api.download(ev.currentTarget.href, label).catch(reportError); };

function facts(items) {
  return h("dl", { class: "facts" }, items.filter(Boolean).map(([k, v]) => h("div", null, h("dt", null, k), h("dd", null, v))));
}

export async function zipView(pid, did, sid, ctx) {
  const [project, matrix] = await Promise.all([api.get(`/projects/${pid}`), api.get(`/projects/${pid}/matrix`)]);
  const dataset = project.datasets.find((d) => d.id === did);
  if (!dataset) throw Object.assign(new Error("Zip not found"), { status: 404 });
  const canEdit = project.role !== "viewer";
  const mine = matrix.cells.filter((c) => c.dataset_id === did);
  if (sid === null && matrix.scenarios.length) {
    const ok = mine.find((c) => c.status === "ok");
    sid = (ok ? ok.scenario_id : matrix.scenarios[0].id);
  }
  const scenario = matrix.scenarios.find((s) => s.id === sid) || null;
  const cell = mine.find((c) => c.scenario_id === sid) || { status: "none" };
  const [result, sdetail] = await Promise.all([
    cell.status !== "none" ? api.get(`/projects/${pid}/results/${sid}/${did}`) : null,
    sid !== null ? api.get(`/projects/${pid}/scenarios/${sid}`) : null,
  ]);
  const base = `/api/projects/${pid}/results/${sid}/${did}`;
  const p = dataset.profile;

  // ------------------------------------------------------------ zip switcher
  const zips = project.datasets;
  const idx = zips.findIndex((d) => d.id === did);
  const go = (d) => { location.hash = `#/p/${pid}/zip/${d.id}` + (sid !== null ? `/${sid}` : ""); };
  const zipPicker = h("select", { "aria-label": "Zip", id: "zip" },
    zips.map((d) => h("option", { value: d.id, selected: d.id === did },
      d.name + (d.category && d.category !== d.name.replace(/^VB/, "") ? ` (category ${d.category})` : ""))));
  zipPicker.addEventListener("change", () => go(zips.find((d) => String(d.id) === zipPicker.value)));
  zipPicker.style.width = "auto";
  const zipNav = h("span", { class: "zipnav" },
    h("button", { type: "button", disabled: idx <= 0, title: "Previous zip", "aria-label": "Previous zip", onclick: () => go(zips[idx - 1]) }, "\u2039"),
    zipPicker,
    h("button", { type: "button", disabled: idx >= zips.length - 1, title: "Next zip", "aria-label": "Next zip", onclick: () => go(zips[idx + 1]) }, "\u203a"));

  // ----------------------------------------------------------------- header
  const picker = h("select", { "aria-label": "Scenario" },
    matrix.scenarios.map((s) => {
      const c = mine.find((x) => x.scenario_id === s.id) || { status: "none" };
      const tag = c.status === "none" ? " (not run)" : c.status === "error" ? " (error)" : c.stale ? " (out of date)" : "";
      return h("option", { value: s.id, selected: s.id === sid }, s.name + tag);
    }));
  picker.addEventListener("change", () => { location.hash = `#/p/${pid}/zip/${did}/${picker.value}`; });
  const runBtn = h("button", { type: "button", class: "primary" }, cell.status === "none" ? "Run scenario" : "Run again");
  runBtn.addEventListener("click", async () => {
    runBtn.disabled = true;
    runBtn.textContent = "Running…";
    try {
      const [out] = await api.post(`/projects/${pid}/scenarios/${sid}/run`, { dataset_id: did });
      toast(out.status === "ok" ? "Run completed" : "The run failed: " + out.error, out.status !== "ok");
      ctx.route();
    } catch (err) { reportError(err); runBtn.disabled = false; runBtn.textContent = "Run again"; }
  });

  const head = h("div", { class: "pagehead" },
    h("div", null, h("h1", null, dataset.name),
      h("div", { class: "sub" },
        `${dataset.category ? "Category " + dataset.category : "No category"}, ${p.cohort_count} vintages ` +
        `${p.cohort_first} to ${p.cohort_last}, last bucket ${p.last_bucket}, data to ${p.report_month_data}, ` +
        `rate in file ${fmt.pct(p.rate_in_file)}, opening exposure ${fmt.moneyShort(p.opening_exposure)}`),
      p.structure_ok === false
        ? h("div", { class: "sub tie-bad" }, "The run-off data cannot be used: " + p.structure_problem)
        : null),
    h("div", { class: "actions" },
      h("label", { class: "small muted", for: "zip" }, "Zip"), zipNav,
      scenario ? h("label", { class: "small muted", for: "scn" }, "Scenario") : null,
      scenario ? Object.assign(picker, { id: "scn" }) : null,
      scenario && canEdit ? runBtn : null,
      scenario ? h("a", { class: "btn", href: `#/p/${pid}/scenario/${sid}` }, canEdit ? "Edit scenario" : "View scenario") : null));
  picker.style.width = "auto";

  const trail = [{ label: "Projects", href: "#/projects" }, { label: project.name, href: `#/p/${pid}` }, { label: dataset.name }];
  if (!scenario) {
    return { trail, node: h("div", null, head, h("section", { class: "block" },
      h("p", { class: "empty" }, "This project has no scenarios yet. Create one on the project page, then run it."))) };
  }

  // ------------------------------------------------------------- assumptions
  // The current scenario values with this zip's own values laid on top. Editable here so a
  // reviewer can change an assumption and rerun without leaving the results.
  const override = sdetail.overrides[String(did)] || {};
  const effective = { ...sdetail.params, ...override };
  const formCtx = {
    eventTypes: [...new Set(project.datasets.flatMap((d) => d.profile.event_types || []))],
  };
  if (!formCtx.eventTypes.length) formCtx.eventTypes = ["Lifetime", "LifetimeSingle", "TwelveMonthSingle"];
  const editAssumptions = () => {
    const form = paramForm(sdetail.params, formCtx, { override });
    const runAfter = async (datasetId) => {
      const out = await api.post(`/projects/${pid}/scenarios/${sid}/run`, datasetId ? { dataset_id: datasetId } : {});
      const bad = out.filter((o) => o.status === "error");
      toast(bad.length ? `Saved. ${bad.length} of ${out.length} zip(s) failed: ${bad[0].error}` : `Saved and run (${out.length} zip${out.length === 1 ? "" : "s"})`, bad.length > 0);
      ctx.route();
    };
    openDialog({
      title: `Assumptions for ${dataset.name} under ${scenario.name}`, wide: true,
      body: h("div", null,
        h("p", { class: "muted" }, "Tick an assumption to give this zip its own value; unticked ones follow the scenario. " +
          "Save for this zip keeps every other zip as it is. Save for all zips writes the ticked values into the scenario itself."),
        form.node),
      actions: [{ label: "Cancel" }, {
        label: "Save for all zips and run",
        run: async () => {
          let values;
          try { values = form.values(); } catch (err) { toast(err.message, true); return true; }
          if (!Object.keys(values).length) { toast("Tick at least one assumption", true); return true; }
          await api.put(`/projects/${pid}/scenarios/${sid}`, { params: { ...sdetail.params, ...values } });
          const rest = Object.fromEntries(Object.entries(override).filter(([k]) => !(k in values)));
          if (Object.keys(rest).length !== Object.keys(override).length) {
            await api.put(`/projects/${pid}/scenarios/${sid}/overrides/${did}`, { params: rest });
          }
          await runAfter(null);
        },
      }, {
        label: "Save for this zip and run", kind: "primary",
        run: async () => {
          let values;
          try { values = form.values(); } catch (err) { toast(err.message, true); return true; }
          await api.put(`/projects/${pid}/scenarios/${sid}/overrides/${did}`, { params: values });
          await runAfter(did);
        },
      }],
    });
  };
  const nOverride = Object.keys(override).length;
  const assumptions = h("section", { class: "block" },
    h("header", null,
      h("h2", null, "Assumptions"),
      h("div", { class: "actions" },
        h("span", { class: "muted small" }, nOverride
          ? `${nOverride} value${nOverride === 1 ? "" : "s"} specific to this zip, shown in blue. The rest follow ${scenario.name}.`
          : `All values follow ${scenario.name}. Select ? on any assumption for an explanation.`),
        canEdit ? h("button", { type: "button", onclick: editAssumptions }, "Edit assumptions") : null)),
    h("div", { class: "assume" }, FIELDS.map((f) => {
      const text = fieldText(f, effective);
      const i = text.indexOf(": ");
      const own = fieldSet(f, override);
      return h("div", null,
        h("span", { class: "k" }, text.slice(0, i), helpButton(f.name)),
        h("span", { class: "v" + (own ? " ovr" : ""), title: own ? "This zip has its own value" : "" }, text.slice(i + 2)));
    })));

  if (!result) {
    return { trail, node: h("div", null, head, assumptions, h("section", { class: "block" },
      h("p", { class: "empty" }, `${scenario.name} has not been run for this zip yet.` + (canEdit ? " Select Run scenario, or edit the assumptions and save." : "")))) };
  }
  if (result.status === "error") {
    return { trail, node: h("div", null, head,
      h("p", { class: "notice error" }, "This run failed: " + result.error), assumptions,
      h("section", { class: "block" }, h("h2", null, "Parameters used in the failed run"), paramTable(result.effective_params))) };
  }

  const pay = result.payload, avg = pay.averages, cfg = pay.config, prm = result.effective_params;
  const R = pay.results, L = pay.lgd_ts;
  if (result.legacy) {
    // computed before the app was brought in line with the slim workbook: its figures are not current
    return { trail, node: h("div", null, head,
      h("p", { class: "notice" }, "This result was computed with an earlier version of the model, before the app was brought in line with the V1 workbook (20 November 2026). Run the scenario again to see current figures."),
      assumptions) };
  }
  const ORIG = "Original LGD (risk suite, rebuilt)";
  const vintageLine = cfg.vintage_filter
    ? `Vintages from ${cfg.vintage_start} to ${cfg.vintage_last} (${cfg.cohorts_included} of ${cfg.cohorts_total}, ${Math.round(cfg.exposure_share * 100)}% of exposure)`
    : `All vintages (${cfg.vintage_first} to ${cfg.vintage_last}, ${cfg.cohorts_total} vintages)`;
  if (cfg.report_month) head.querySelector(".sub").append(h("div", null, `Report month ${cfg.report_month} (last month in the data ${cfg.report_month_data})`));
  head.querySelector(".sub").append(h("div", null, vintageLine));

  // ---------------------------------------------------------------- notices
  const selShape = SHAPES.find((x) => x.shape === cfg.shape) || SHAPES[0];
  const notices = h("div");
  if (result.stale) notices.append(h("p", { class: "notice" }, "The scenario, an override or the zip's data changed after this run. The figures below are from the earlier inputs. Run again to refresh them and to export to Excel."));
  for (const w of pay.warnings) notices.append(h("p", { class: "notice" }, w));

  // --------------------------------------------------------------- headline
  const headline = h("section", { class: "block" },
    h("header", null, h("h2", null, "Exposure-weighted LGD across all TermSteps"),
      h("span", { class: "muted small" }, `Run ${fmt.date(result.computed_at)}`)),
    rail(avg, cfg.shape),
    facts([
      ["Change vs original", fmt.signed(avg.change)],
      ["Tail shape", cfg.shape_label],
      ["Discount rate", `${fmt.pct(cfg.rate)} (from ${cfg.rate_from})`],
      ["λ", fmt.num(cfg.lam, 4)],
      ["Half-life", `${cfg.half_life.toFixed(1)} months`],
      ["Log-normal μ, σ", `${fmt.num(cfg.mu, 3)}, ${fmt.num(cfg.sigma, 3)}`],
      ["Log-logistic α, β", `${fmt.num(cfg.alpha, 3)}, ${fmt.num(cfg.beta, 3)}`],
      ["Credibility cut", fmt.moneyShort(cfg.min_exposure)],
      ["Observed TermSteps", `${cfg.n_obs} of ${cfg.target_ts} to the target`],
      [`Balance factor at TermStep ${cfg.target_ts}`, fmt.lgd(cfg.balance_factor_target)],
    ]));

  // ------------------------------------------------------------------ checks
  // The workbook's dashboard status: the checks that can flag a run that has finished.
  const checks = h("section", { class: "block" },
    h("header", null, h("h2", null, "Model status"),
      h("span", { class: "chip " + (cfg.status === "READY" ? "ready" : "attention") }, cfg.status)),
    h("div", { class: "checks" }, (pay.checks || []).map((c) =>
      h("div", null, checkChip(c.status), h("span", { class: "k" }, c.check), h("span", { class: "v" }, c.detail)))));

  // ------------------------------------------------ forecast curve parameters
  // Every number behind the three forecast curves: the shape's parameters as fitted and as
  // used, and the level that anchors the shape on TermStep 1 and on the base row.
  const onBound = (cfg.on_bound || "").split(" ").filter(Boolean);
  const bound = (name) => (onBound.includes(name) ? " (on bound)" : "");
  const curveRows = [
    { shape: "Exponential", formula: "s(b) = e^(−λb)", params: `λ = ${fmt.num(cfg.lam, 4)}${bound("λ")}`,
      extra: `half-life ${cfg.half_life.toFixed(1)} months`, k: "level_exp", wsse: cfg.wsse_exp, sel: cfg.shape === "exp" },
    { shape: "Log-normal", formula: "s(b) = (1/b)·exp(−(ln b − μ)² / (2σ²))",
      params: `μ = ${fmt.num(cfg.mu, 3)}${bound("μ")}; σ = ${fmt.num(cfg.sigma, 3)}${bound("σ")}`,
      extra: `peak at month ${cfg.logn_peak.toFixed(1)}`, k: "level_logn", wsse: cfg.wsse_logn, sel: cfg.shape === "logn" },
    { shape: "Log-logistic", formula: "s(b) = (b/α)^(β−1) / (1 + (b/α)^β)²",
      params: `α = ${fmt.num(cfg.alpha, 3)}${bound("α")}; β = ${fmt.num(cfg.beta, 3)}${bound("β")}`,
      extra: cfg.ll_peak > 0 ? `peak at month ${cfg.ll_peak.toFixed(1)}` : "no interior peak",
      k: "level_ll", wsse: cfg.wsse_ll, sel: cfg.shape === "ll" },
  ].map((r) => ({ ...r, shape: r.shape + (r.sel ? " (selected)" : ""), level1: R[r.k][0] }));
  const sig6 = (v) => (v === null || v === undefined ? blank : v.toPrecision(6));
  const curveParams = h("section", { class: "block" },
    h("header", null, h("h2", null, "Tail shape parameters"),
      h("span", { class: "muted small" },
        `Fitted on TermStep 1, months ${cfg.fit_start} to ${cfg.ref_cred} (${cfg.fit_points} points), ` +
        "each point weighted by b ÷ mean(b). Beyond the last credible bucket, " +
        "RecoveryPct(ts, b) = level(ts) × s(b)."),
    ),
    dataTable([
      { label: "Shape", key: "shape" },
      { label: "Formula", key: "formula" },
      { label: "Parameters fitted", key: "params" },
      { label: "Derived", key: "extra" },
      { label: "Level, TermStep 1", key: "level1", num: true, fmt: sig6 },
      { label: "Fit error (WSSE)", key: "wsse", num: true, fmt: fmt.sci },
    ], curveRows, { plain: true, rowClass: (r) => (r.sel ? "selectedrow" : "") }));

  // ----------------------------------------------------------------- charts
  // charts stop at the last TermStep that has data; the tables keep every row
  const ts = R.ts, T = L.ts;
  const pts = (xs, ys) => xs.map((x, i) => [x, ys[i]]);
  const cA = h("div"), cB = h("div"), cC = h("div"), cD = h("div"), cE = h("div"), cF = h("div");
  const APPLIED = "#4a3aa7";
  let applied = { available: false };
  const drawCharts = async () => {
    try { applied = await api.get(`/projects/${pid}/results/${sid}/${did}/applied`); } catch (err) { reportError(err); }
    const appliedLgd = applied.available
      ? [{ name: `Client applied (${applied.label}), implied LGD`, color: APPLIED, dash: true, pts: pts(applied.ts, applied.lgd) }] : [];
    lineChart(cA, {
      title: "LGD by TermStep: original against each tail shape",
      subtitle: "The gap to the dashed line is what truncation of the triangle was costing.",
      xLabel: "TermStep",
      series: [
        { name: ORIG, color: COLORS.file, dash: true, pts: pts(ts, R.lgd_orig) },
        { name: "Exponential", color: COLORS.exp, pts: pts(ts, R.lgd_exp) },
        { name: "Log-normal", color: COLORS.logn, pts: pts(ts, R.lgd_logn) },
        { name: "Log-logistic", color: COLORS.ll, pts: pts(ts, R.lgd_ll) },
        ...(applied.available ? [{ name: `Client applied (${applied.label}), implied LGD`, color: APPLIED, dash: true,
          pts: pts(ts, applied.lgd.slice(0, ts.length)) }] : []),
      ],
    });
    lineChart(cB, {
      title: `Change vs original by TermStep (${cfg.shape_label.toLowerCase()})`,
      subtitle: "Selected LGD less the original LGD rebuilt from the observed buckets alone.",
      xLabel: "TermStep",
      series: [{ name: "Change", color: selShape.color, pts: pts(ts, R.change) }],
    });
    lineChart(cC, {
      title: `LGD to TermStep ${cfg.target_ts}`,
      subtitle: `Each TermStep's own row to TermStep ${cfg.n_obs}, then TermStep 1's cash curve rolled forward.`,
      xLabel: "TermStep",
      refs: [{ x: cfg.n_obs, label: "Last observed" }],
      series: [
        { name: "Own row", color: COLORS.file, dash: true, pts: pts(T, L.lgd_own) },
        { name: "Derived from TermStep 1", color: selShape.color, pts: pts(T, L.lgd_derived) },
        { name: "Final", color: COLORS.final, width: 2.5, pts: pts(T, L.lgd_final) },
        ...appliedLgd,
      ],
    });
    lineChart(cD, {
      title: "Balance factor by TermStep",
      subtitle: "The share of TermStep 1's balance still outstanding, from its cash curve. The derived rows divide by it.",
      xLabel: "TermStep",
      series: [{ name: "Balance factor", color: COLORS.final, pts: pts(T, L.balance_factor) }],
    });
    drawCurve(1);
    drawCompare();
  };

  const tsInput = h("input", { type: "number", min: 1, max: pay.n, value: 1, "aria-label": "TermStep" });
  let curveToken = 0;
  async function drawCurve(t) {
    const token = ++curveToken;
    try {
      const c = await api.get(`/projects/${pid}/results/${sid}/${did}/curve?ts=${t}`);
      if (token !== curveToken) return;
      lineChart(cE, {
        title: `RecoveryPct by month at TermStep ${c.ts}`,
        subtitle: "Log scale. Observed months are kept to the last credible bucket; each shape continues from there.",
        xLabel: "Month since default", yLog: true,
        control: [h("span", null, "TermStep"), tsInput],
        refs: [{ x: c.last_cred, label: "Last credible" }],
        series: [
          { name: "Observed", color: COLORS.final, dots: true, pts: pts(c.bucket, c.observed) },
          { name: "Exponential", color: COLORS.exp, pts: pts(c.bucket, c.exp) },
          { name: "Log-normal", color: COLORS.logn, pts: pts(c.bucket, c.logn) },
          { name: "Log-logistic", color: COLORS.ll, pts: pts(c.bucket, c.ll) },
          ...(c.applied ? [{ name: `Client applied (${c.applied_label})`, color: APPLIED, dash: true, pts: pts(c.bucket, c.applied) }] : []),
        ],
      });
    } catch (err) { reportError(err); }
  }
  tsInput.addEventListener("change", () => {
    const t = Math.min(pay.n, Math.max(1, Math.round(Number(tsInput.value) || 1)));
    tsInput.value = t;
    drawCurve(t);
  });

  async function drawCompare() {
    // One cohort across scenarios, or this scenario across cohorts: the same switch as the project page.
    try {
      const series = await api.get(`/projects/${pid}/series`);
      clear(cF).className = "";
      const block = compareBlock({
        pid, datasets: project.datasets, scenarios: matrix.scenarios, series,
        view: { axis: "dataset", datasetId: did, scenarioId: sid },
      });
      cF.append(block.node);
      block.draw();
    } catch (err) { reportError(err); }
  }

  // ----------------------------------------------------------------- tables
  const sel = selShape.key;
  const lgdCol = (label, key) => ({ label, key, num: true, fmt: fmt.lgd, cls: key === sel ? "sel" : "" });
  const six = (v) => (v === null || v === undefined ? blank : v.toPrecision(6));
  // the Results sheet, column for column
  const resultsTable = () => dataTable([
    { label: "TermStep", key: "ts", num: true },
    { label: "Exposure at default (R)", key: "exposure", num: true, fmt: fmt.money },
    { label: "Last observed bucket", key: "last_obs", num: true },
    { label: "Last credible bucket", key: "last_cred", num: true },
    { label: "Anchor window starts", key: "win_start", num: true },
    { label: "Observed PV to last credible", key: "obs_pv", num: true, fmt: fmt.lgd },
    { label: "Original LGD before floor", key: "lgd_orig_unfloored", num: true, fmt: fmt.lgd },
    { label: ORIG, key: "lgd_orig", num: true, fmt: fmt.lgd },
    { label: "Observed recoveries in window", key: "win_sum", num: true, fmt: six },
    { label: "Level exponential", key: "level_exp", num: true, fmt: six },
    { label: "Level log-normal", key: "level_logn", num: true, fmt: six },
    { label: "Level log-logistic", key: "level_ll", num: true, fmt: six },
    lgdCol("LGD exponential", "lgd_exp"), lgdCol("LGD log-normal", "lgd_logn"), lgdCol("LGD log-logistic", "lgd_ll"),
    { label: "LGD selected", key: "lgd_selected", num: true, fmt: fmt.lgd, cls: "sel" },
    { label: "Change vs original", key: "change", num: true, fmt: fmt.lgd },
    { label: "Months added by the tail", key: "months_added", num: true },
  ], columnsToRows(R));
  // the LGD_Target sheet
  const lgdTable = () => dataTable([
    { label: "TermStep", key: "ts", num: true },
    { label: "Balance factor (TermStep 1 curve)", key: "balance_factor", num: true, fmt: fmt.lgd },
    { label: "Own-row LGD (Results)", key: "lgd_own", num: true, fmt: fmt.lgd },
    { label: "Derived LGD (TermStep 1 rolled forward)", key: "lgd_derived", num: true, fmt: fmt.lgd },
    { label: "LGD FINAL", key: "lgd_final", num: true, fmt: fmt.lgd, cls: "sel" },
    { label: "Source", key: "source" },
    { label: "Own row less derived", key: "own_less_derived", num: true, fmt: fmt.lgd },
  ], columnsToRows(L), { rowClass: (r) => (r.source === "Derived" ? "derived" : "") });
  // the Fit sheet: TermStep 1's points and their weights
  const fitTable = () => dataTable([
    { label: "Bucket b", key: "b", num: true },
    { label: "RecoveryPct, TermStep 1", key: "r", num: true, fmt: six },
    { label: "Weight (b ÷ mean b)", key: "weight", num: true, fmt: (v) => fmt.num(v, 4) },
  ], columnsToRows(pay.fit));
  const gaps = L.own_less_derived.filter((v) => v !== null && v !== undefined);
  const tables = h("section", { class: "block" },
    h("header", null, h("h2", null, "Tables"),
      h("div", { class: "actions" },
        // Excel workbooks are rebuilt from the current inputs, so they wait for a fresh run
        result.stale
          ? h("button", { type: "button", disabled: true, title: "Run the scenario again to export to Excel" }, "Excel, values")
          : h("a", { class: "btn", href: `${base}/export?kind=values`, onclick: dl("Building the values workbook…") }, "Excel, values"),
        h("a", { class: "btn", href: `${base}/export?kind=csv&table=results`, onclick: dl("Preparing the CSV…") }, "CSV, results"),
        h("a", { class: "btn", href: `${base}/export?kind=csv&table=lgd_ts`, onclick: dl("Preparing the CSV…") }, "CSV, LGD to Target"),
        h("a", { class: "btn", href: `${base}/export?kind=csv&table=fit`, onclick: dl("Preparing the CSV…") }, "CSV, fit"),
        h("a", { class: "btn", href: `/api/projects/${pid}/export/results?scenario_id=${sid}`, title: "One workbook with these tables for every cohort under this scenario",
          onclick: dl(`Building the all-cohorts workbook for ${scenario.name}…`) }, "Excel, all cohorts"))),
    tabs([
      { label: `LGD to TermStep ${cfg.target_ts}`, render: () => h("div", null,
          facts([["Own row less derived", gaps.length
                    ? `${fmt.signed(Math.min(...gaps))} to ${fmt.signed(Math.max(...gaps))}` : blank],
                 [`Balance factor at TermStep ${cfg.target_ts}`, fmt.lgd(cfg.balance_factor_target)]]),
          h("div", { class: "small" }, " "), lgdTable()) },
      { label: "Results by TermStep", render: resultsTable },
      { label: "Fit", render: fitTable },
      { label: "Parameters used", render: () => paramTable(prm, result.overrides) },
    ]));

  const assistant = (await assistantEnabled())
    ? assistantPanel({ pid, view: `the results of zip ${dataset.name} (category ${dataset.category}) under scenario ${scenario.name}`,
                       canApply: canEdit, onApplied: ctx.route }) : null;
  return {
    trail,
    node: h("div", null, head, notices, assumptions, headline, checks, curveParams,
      h("div", { class: "charts" }, cA, cC, cE, cB, cD, cF), tables, assistant),
    after: drawCharts,
  };
}

function paramTable(params) {
  const rows = FIELDS.map((f) => {
    const text = fieldText(f, params);
    const i = text.indexOf(": ");
    return { label: text.slice(0, i), value: text.slice(i + 2), hint: f.hint };
  });
  return dataTable([{ label: "Parameter", key: "label" }, { label: "Value", key: "value" }, { label: "Meaning", key: "hint" }], rows, { plain: true });
}
