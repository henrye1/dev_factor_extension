// Results for one zip under one scenario.

import { api } from "./api.js";
import { h, clear, toast, reportError, fmt, dataTable, tabs, columnsToRows, blank, openDialog,
         checkChip, card, btn, iconBtn, statusPill, kvGrid, notice, lgdSplit, icon, segmented } from "./ui.js";
import { lgdRail } from "./rail.js";
import { lineChart, COLORS } from "./chart.js";
import { FIELDS, fieldSet, fieldText, formContext, overrideTable } from "./params.js";
import { helpButton } from "./help.js";
import { assistantEnabled, assistantPanel } from "./assistant.js";

const SHAPES = [
  { key: "lgd_exp", name: "Exponential", color: COLORS.exp, shape: "exp" },
  { key: "lgd_logn", name: "Log-normal", color: COLORS.logn, shape: "logn" },
  { key: "lgd_ll", name: "Log-logistic", color: COLORS.ll, shape: "ll" },
];

const SHAPE_FORMULA = {
  exp: "s(b) = e^(−λb)",
  logn: "s(b) = (1/b)·exp(−(ln b − μ)² / (2σ²))",
  ll: "s(b) = (b/α)^(β−1) / (1 + (b/α)^β)²",
};

// Each shape's fitted parameters, with a BOUND flag on any that finished at the edge of its
// search range: a parameter the data did not pin down is the thing a reviewer must see.
const SHAPE_PARAMS = {
  exp: (c, bound) => h("span", null, "λ ", fmt.num(c.lam, 4), " ", bound("λ")),
  logn: (c, bound) => h("span", null, "μ ", fmt.num(c.mu, 4), " ", bound("μ"),
                        " · σ ", fmt.num(c.sigma, 4), " ", bound("σ")),
  ll: (c, bound) => h("span", null, "α ", fmt.num(c.alpha, 4), " ", bound("α"),
                      " · β ", fmt.num(c.beta, 4), " ", bound("β")),
};

const SHAPE_DERIVED = {
  exp: (c) => `half-life ${fmt.num(c.half_life, 1)} mo`,
  logn: (c) => `peak ${fmt.num(c.logn_peak, 1)} mo`,
  ll: (c) => (c.ll_peak > 0 ? `peak ${fmt.num(c.ll_peak, 1)} mo` : "no interior peak"),
};

/** Which shape fitted the data closest, named rather than left to be read off three numbers. */
function bestFit(cfg) {
  const best = SHAPES.map((s) => s.shape).reduce((a, b) => (cfg["wsse_" + b] < cfg["wsse_" + a] ? b : a));
  return `${fmt.sci(cfg["wsse_" + best])} ${best}`;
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
  const zipNav = h("span", { class: "actions" },
    iconBtn("chevron_left", { title: "Previous zip", disabled: idx <= 0, onclick: () => go(zips[idx - 1]) }),
    zipPicker,
    iconBtn("chevron_right", { title: "Next zip", disabled: idx >= zips.length - 1, onclick: () => go(zips[idx + 1]) }));

  // ----------------------------------------------------------------- header
  const picker = h("select", { "aria-label": "Scenario" },
    matrix.scenarios.map((s) => {
      const c = mine.find((x) => x.scenario_id === s.id) || { status: "none" };
      const tag = c.status === "none" ? " (not run)" : c.status === "error" ? " (error)" : c.stale ? " (out of date)" : "";
      return h("option", { value: s.id, selected: s.id === sid }, s.name + tag);
    }));
  picker.addEventListener("change", () => { location.hash = `#/p/${pid}/zip/${did}/${picker.value}`; });
  const runBtn = btn(cell.status === "none" ? "Run scenario" : "Run again",
                     { kind: "primary", ico: "play_arrow" });
  runBtn.addEventListener("click", async () => {
    runBtn.disabled = true;
    runBtn.lastChild.textContent = "Running…";
    try {
      const [out] = await api.post(`/projects/${pid}/scenarios/${sid}/run`, { dataset_id: did });
      toast(out.status === "ok" ? "Run completed" : "The run failed: " + out.error, out.status !== "ok");
      ctx.route();
    } catch (err) { reportError(err); runBtn.disabled = false; runBtn.lastChild.textContent = "Run again"; }
  });

  const rowsVal = h("b", null, fmt.int(p.rows));
  const ctxLine = h("div", { class: "ctx" },
    h("span", null, "Category ", h("b", null, dataset.category || "\u2014")),
    h("span", null, "Event ", h("b", null, (p.event_types || ["\u2014"])[0])),
    h("span", null, "Rows ", rowsVal),
    h("span", null, "Last bucket ", h("b", null, p.last_bucket)),
    h("span", null, "Data end ", h("b", null, p.report_month_data)),
    h("span", null, "Rate ", h("b", null, fmt.pct(p.rate_in_file)), " from debug.json"),
    h("span", null, "Opening exposure ", h("b", null, fmt.moneyShort(p.opening_exposure))));
  const head = h("div", { class: "pagehead" },
    h("div", null,
      h("div", { class: "over" }, "Result \u00b7 zip under scenario"),
      h("h1", null, dataset.name,
        scenario ? h("span", { class: "reg" }, " under ") : "", scenario ? scenario.name : ""),
      p.structure_ok === false
        ? h("div", { class: "sub bad" }, "The run-off data cannot be used: " + p.structure_problem)
        : null),
    h("div", { class: "actions" },
      zipNav,
      scenario ? Object.assign(picker, { id: "scn", "aria-label": "Scenario" }) : null,
      scenario ? btn(canEdit ? "Edit scenario" : "View scenario",
                     { ico: "tune", href: `#/p/${pid}/scenario/${sid}` }) : null,
      scenario && canEdit ? runBtn : null),
    ctxLine);
  picker.style.width = "auto";

  const trail = [{ label: "Projects", href: "#/projects" }, { label: project.name, href: `#/p/${pid}` }, { label: dataset.name }];
  if (!scenario) {
    return { trail, node: h("div", { class: "page" }, head, card({
      body: h("p", { class: "empty" }, "This project has no scenarios yet. Create one on the project page, then run it.") })) };
  }

  // ------------------------------------------------------------- assumptions
  // The current scenario values with this zip's own values laid on top. Editable here so a
  // reviewer can change an assumption and rerun without leaving the results.
  const override = sdetail.overrides[String(did)] || {};
  const effective = { ...sdetail.params, ...override };
  // the hints quote this zip's own defaults, so "blank" names a figure rather than a policy
  const formCtx = formContext([dataset, ...project.datasets.filter((d) => d.id !== did)]);
  if (!formCtx.eventTypes.length) formCtx.eventTypes = ["Lifetime", "LifetimeSingle", "TwelveMonthSingle"];
  // Saving here can touch one zip or every zip under the scenario, and until now the only
  // thing that said which was the wording on two buttons. The choice is made first, in the
  // open, with what each one costs counted out beside it.
  const editAssumptions = () => {
    const zips = project.datasets;
    const tbl = overrideTable(sdetail.params, formCtx, {
      override, owner: dataset.name, onChange: () => paintFoot(),
    });

    let scope = "zip";
    const changedLine = h("span", { class: "lbl grow" });
    const cta = h("span");
    const counts = { zip: h("span", { class: "nums" }), all: h("span", { class: "nums" }) };

    // a zip only changes under "the scenario" if it is not already overriding what is written
    const othersAffected = () => {
      const names = tbl.ticked();
      return zips.filter((d) => d.id !== did).filter((d) => {
        const own = sdetail.overrides[String(d.id)] || {};
        return names.some((n) => !Object.prototype.hasOwnProperty.call(own, n));
      }).length;
    };

    const scopeCard = (key, title, what) => {
      const card = h("button", { type: "button", role: "radio", class: "scope",
                                 "aria-checked": String(scope === key),
                                 onclick: () => { scope = key; paintFoot(); } },
        h("span", { class: "hd" }, icon(scope === key ? "radio_button_checked" : "radio_button_unchecked"), title),
        h("span", { class: "what" }, what),
        counts[key]);
      return card;
    };
    const zipCard = scopeCard("zip", `This zip only \u00b7 ${dataset.name}`,
      `Saves the ticked values as ${dataset.name} overrides. The scenario is unchanged.`);
    const allCard = scopeCard("all", `The scenario \u00b7 all ${zips.length} zip${zips.length === 1 ? "" : "s"}`,
      `Rewrites \u201c${scenario.name}\u201d for every zip. Overrides on other zips are kept.`);

    const paintFoot = () => {
      for (const [key, el] of [["zip", zipCard], ["all", allCard]]) {
        el.setAttribute("aria-checked", String(scope === key));
        const ico = el.querySelector(".hd svg");
        if (ico) ico.replaceWith(icon(scope === key ? "radio_button_checked" : "radio_button_unchecked"));
      }
      const others = othersAffected();
      clear(counts.zip).append(
        h("span", null, h("b", null, "1"), " result re-runs"),
        h("span", null, h("b", null, "0"), " other zips touched"));
      clear(counts.all).append(
        h("span", null, h("b", null, String(zips.length)), ` result${zips.length === 1 ? "" : "s"} re-run`),
        h("span", { class: others ? "warn" : "" }, h("b", null, String(others)),
          ` other zip${others === 1 ? "" : "s"} change${others === 1 ? "s" : ""}`));
      const diff = tbl.changed();
      changedLine.textContent = diff.length
        ? "Changed: " + diff.map((d) => `${d.label} ${d.from} \u2192 ${d.to}`).join(", ")
        : "Nothing changed yet.";
      cta.textContent = scope === "zip"
        ? `Save for ${dataset.name} and run 1`
        : `Save the scenario and run ${zips.length}`;
    };

    const runAfter = async (datasetId) => {
      const out = await api.post(`/projects/${pid}/scenarios/${sid}/run`, datasetId ? { dataset_id: datasetId } : {});
      const bad = out.filter((o) => o.status === "error");
      toast(bad.length ? `Saved. ${bad.length} of ${out.length} zip(s) failed: ${bad[0].error}`
                       : `Saved and run (${out.length} zip${out.length === 1 ? "" : "s"})`, bad.length > 0);
      ctx.route();
    };

    const save = async () => {
      let values;
      try { values = tbl.values(); } catch (err) { toast(err.message, true); return; }
      if (scope === "all") {
        if (!Object.keys(values).length) { toast("Tick at least one assumption", true); return; }
        await api.put(`/projects/${pid}/scenarios/${sid}`, { params: { ...sdetail.params, ...values } });
        // what this zip now shares with the scenario is no longer a departure from it
        const rest = Object.fromEntries(Object.entries(override).filter(([k]) => !(k in values)));
        if (Object.keys(rest).length !== Object.keys(override).length) {
          await api.put(`/projects/${pid}/scenarios/${sid}/overrides/${did}`, { params: rest });
        }
        await runAfter(null);
      } else {
        await api.put(`/projects/${pid}/scenarios/${sid}/overrides/${did}`, { params: values });
        await runAfter(did);
      }
    };

    openDialog({
      over: `${dataset.name} \u00b7 ${scenario.name}`,
      title: "Edit assumptions",
      wide: true, cls: "assumpdlg",
      body: tbl.node,
      foot: ({ close }) => {
        const saveBtn = btn("", { kind: "primary", ico: "play_arrow" });
        saveBtn.append(cta);
        saveBtn.addEventListener("click", async () => {
          saveBtn.disabled = true;
          try { await save(); close(); } catch (err) { reportError(err); saveBtn.disabled = false; }
        });
        return h("div", { class: "foot scopefoot" },
          h("div", { class: "over" }, "Apply to"),
          h("div", { class: "scopes", role: "radiogroup", "aria-label": "Apply to" }, zipCard, allCard),
          h("div", { class: "row2" }, changedLine,
            btn("Cancel", { kind: "ghost", onclick: close }), saveBtn));
      },
    });
    paintFoot();
  };

  const nOverride = Object.keys(override).length;
  // The ten settings as the summit's first column: one per line, values this zip sets for
  // itself tinted, every one with its help.
  const inputsGroup = () => h("div", { class: "grp" },
    h("div", { class: "over" }, "Inputs \u00b7 assumptions used",
      canEdit ? h("span", { class: "acts" },
        btn("Edit", { kind: "ghost", ico: "edit", onclick: editAssumptions })) : null),
    kvGrid(FIELDS.map((f) => {
      const text = fieldText(f, effective);
      const i = text.indexOf(": ");
      return [text.slice(0, i), text.slice(i + 2),
              { own: fieldSet(f, override), help: helpButton(f.name) }];
    })),
    h("div", { class: "hint" }, nOverride
      ? `${nOverride} value${nOverride === 1 ? "" : "s"} set for this zip only, tinted. The rest follow ${scenario.name}.`
      : "All ten follow the scenario. A value set for this zip only is tinted."));

  if (!result) {
    return { trail, node: h("div", { class: "page" }, head, card({
      body: h("p", { class: "empty" }, `${scenario.name} has not been run for this zip yet.` +
        (canEdit ? " Select Run scenario, or edit the assumptions and save." : "")) })) };
  }
  if (result.status === "error") {
    return { trail, node: h("div", { class: "page" }, head,
      notice("error", h("b", null, "Run failed. "), result.error),
      card({ title: "Parameters used in the failed run", body: paramTable(result.effective_params) })) };
  }

  const pay = result.payload, avg = pay.averages, cfg = pay.config, prm = result.effective_params;
  const R = pay.results, L = pay.lgd_ts;
  if (result.legacy) {
    // computed before the app was brought in line with the slim workbook: its figures are not current
    return { trail, node: h("div", { class: "page" }, head,
      notice("info", "This result was made by an earlier model version and cannot be shown. ",
             "Run the scenario again to rebuild it.")) };
  }
  const ORIG = "Original LGD (risk suite, rebuilt)";
  const vintageLine = cfg.vintage_filter
    ? `Vintages from ${cfg.vintage_start} to ${cfg.vintage_last} (${cfg.cohorts_included} of ${cfg.cohorts_total}, ${Math.round(cfg.exposure_share * 100)}% of exposure)`
    : `All vintages (${cfg.vintage_first} to ${cfg.vintage_last}, ${cfg.cohorts_total} vintages)`;
  rowsVal.textContent = fmt.int(cfg.rows);        // the rows the kept vintages contribute
  ctxLine.append(h("span", null, "Vintages ", h("b", null, `${cfg.cohorts_included} of ${cfg.cohorts_total}`),
                   `, ${cfg.vintage_start || cfg.vintage_first} on, ${Math.round(cfg.exposure_share * 100)}% of EAD`),
                 h("span", null, "Report month ", h("b", null, cfg.report_month)),
                 h("span", { class: "mut" }, "Run ", fmt.date(result.computed_at)));
  void vintageLine;

  // ---------------------------------------------------------------- notices
  const selShape = SHAPES.find((x) => x.shape === cfg.shape) || SHAPES[0];
  const notices = h("div");
  if (result.stale) notices.append(h("p", { class: "notice" }, "The scenario, an override or the zip's data changed after this run. The figures below are from the earlier inputs. Run again to refresh them and to export to Excel."));
  for (const w of pay.warnings) notices.append(h("p", { class: "notice" }, w));

  // --------------------------------------------------------------- the summit
  // The first screenful answers the only two questions that matter on arrival: what is the
  // number, and can I trust it. Everything after this card is the working.
  const strip = h("div", { class: "strip" },
    h("div", { class: "st" }, statusPill(cfg.status), h("span", { class: "mut small" }, "Model status")),
    ...(pay.checks || []).map((c) => h("div", { class: "ck" },
      checkChip(c.status), h("span", { class: "nm" }, c.check),
      h("span", { class: "dt", title: c.detail },
        c.check === "Fit window" ? `${c.detail}, ${cfg.fit_start}\u2013${cfg.ref_cred}`
        : c.check === "Parameters identified" && c.status === "PASS" ? "All inside their search range"
        : c.detail))));

  const marks = SHAPES.map((s) => ({ name: s.name, lgd: avg[s.key], color: s.color,
                                     selected: s.shape === cfg.shape }));
  marks.push({ name: "Original", lgd: avg.lgd_orig, color: COLORS.file, selected: false });

  const summit = h("div", { class: "summit" },
    h("div", { class: "headline" },
      h("div", { class: "over" }, "Final LGD \u00b7 exposure-weighted"),
      lgdSplit(avg.lgd_final, avg.lgd_orig),
      h("div", null,
        h("span", { class: "sw" }), " ",
        h("b", null, cfg.shape_label), h("span", { class: "mut" }, " selected by scenario")),
      h("hr"),
      h("div", { class: "kv" },
        h("div", null, h("span", { class: "k" }, "Change vs original"),
          h("span", { class: "delta" }, fmt.bp(avg.change)),
          h("span", { class: "k" }, fmt.signed10(avg.change))),
        h("div", null, h("span", { class: "k" }, "Original LGD"),
          h("span", { class: "delta" }, fmt.lgd7(avg.lgd_orig)),
          h("span", { class: "k" }, "risk suite, no extension")),
        h("div", null, h("span", { class: "k" }, "Before the hand-over fix"),
          h("span", { class: "delta" }, fmt.lgd7(avg.lgd_selected)),
          h("span", { class: "k" }, "selected shape, own row then derived")))),
    lgdRail(marks, avg.lgd_orig));
  summit.querySelector(".sw").style.background = selShape.color;

  // inputs, outputs and diagnostics read as three different kinds of thing, so they sit in
  // three columns rather than one undifferentiated list of facts
  const swatch = (c) => { const e = h("span", { class: "sw" }); e.style.background = c; return e; };
  const onBound = (cfg.on_bound || "").split(" ").filter(Boolean);
  const bound = (n) => (onBound.includes(n) ? h("span", { class: "flag" }, "BOUND") : null);
  const groups = h("div", { class: "groups" },
    inputsGroup(),
    h("div", { class: "grp" },
      h("div", { class: "over" }, "Fitted \u00b7 outputs of the fit"),
      kvGrid([
        [[swatch(COLORS.exp), " \u03bb"], h("span", null, fmt.num(cfg.lam, 4), " ", bound("\u03bb"))],
        ["Half-life", fmt.num(cfg.half_life, 1) + " months"],
        [[swatch(COLORS.logn), " \u03bc \u00b7 \u03c3"],
         h("span", null, fmt.num(cfg.mu, 4), " \u00b7 ", fmt.num(cfg.sigma, 4), " ",
           bound("\u03bc"), bound("\u03c3"))],
        [[swatch(COLORS.ll), " \u03b1 \u00b7 \u03b2"],
         h("span", null, fmt.num(cfg.alpha, 4), " \u00b7 ", fmt.num(cfg.beta, 4), " ",
           bound("\u03b1"), bound("\u03b2"))],
        ["Fit points", `${cfg.fit_points} months ${cfg.fit_start}\u2013${cfg.ref_cred}`],
        ["Months added", `${Math.max(...R.months_added)} to ${cfg.max_bucket}`],
      ])),
    h("div", { class: "grp" },
      h("div", { class: "over" }, "Diagnostics \u00b7 how far to trust it"),
      kvGrid([
        ["Last credible bucket", String(cfg.ref_cred)],
        ["Observed TermSteps", `${cfg.n_obs} of ${cfg.target_ts}`],
        ["Balance factor at target", fmt.lgd(cfg.balance_factor_target)],
        ["Exposure (weighting)", fmt.moneyShort(avg.exposure_total)],
        ["Best fit error", bestFit(cfg)],
        ["Selected fit error", `${fmt.sci(cfg["wsse_" + cfg.shape])} ${cfg.shape}`],
      ])));

  const summitCard = h("section", { class: "card" }, strip, summit, groups);

  // ------------------------------------------------- tail shape parameters
  // All three are fitted on every run; the table says what each one produced and what it
  // would have cost, so choosing between them is a reading rather than a leap of faith.
  const shapeRows = SHAPES.map((s) => ({
    key: s.shape,
    shape: h("span", null, swatch(s.color), " ", s.name,
             s.shape === cfg.shape ? h("span", { class: "pill p-info" }, "Selected") : null),
    formula: SHAPE_FORMULA[s.shape],
    params: SHAPE_PARAMS[s.shape](cfg, bound),
    derived: SHAPE_DERIVED[s.shape](cfg),
    level: R["level_" + s.shape][0],
    wsse: cfg["wsse_" + s.shape],
    lgd: avg[s.key],
    change: avg[s.key] - avg.lgd_orig,
  }));
  const lowest = shapeRows.reduce((a, b) => (b.wsse < a.wsse ? b : a)).key;
  const shapeParams = card({
    title: "Tail shape parameters",
    note: "All three are fitted on every run; one is selected.",
    flush: true,
    body: dataTable([
      { label: "Shape", key: "shape", num: false },
      { label: "Formula", key: "formula", num: false },
      { label: "Fitted parameters", key: "params", num: false },
      { label: "Derived", key: "derived", num: false },
      { label: "Level at TermStep 1", key: "level", fmt: (v) => fmt.sci6(v) },
      { label: "Fit error (WSSE)", key: "wsse",
        fmt: (v, r) => h("span", null, fmt.sci(v), r.key === lowest ? h("span", { class: "mut" }, " lowest") : null) },
      { label: "LGD", key: "lgd", fmt: fmt.lgd7 },
      { label: "Change", key: "change", fmt: fmt.bp },
    ], shapeRows, { plain: true, rowClass: (r) => (r.key === cfg.shape ? "sel" : "") }),
  });

  // ----------------------------------------------------------------- charts
  // charts stop at the last TermStep that has data; the tables keep every row
  const ts = R.ts, T = L.ts;
  const pts = (xs, ys) => xs.map((x, i) => [x, ys[i]]);
  const cB = h("div", { class: "ch" }), cC = h("div", { class: "ch" });
  const cD = h("div", { class: "ch" }), cE = h("div", { class: "ch" });
  // Three readings, sized by how much of the argument each one carries: the recovery curve is
  // what the tail is actually fitted to and gets the room; the final LGD against the other
  // scenarios is the comparison; change and balance factor are diagnostics, and a diagnostic
  // that is a near-flat line only needs enough height to show that it is flat.
  const tsInput = h("input", { type: "number", min: 1, max: pay.n, value: 1,
                               "aria-label": "TermStep", hidden: true });
  // the shape the scenario selected is the curve being bought, so it is named and drawn heavier
  const shapeTag = (shape) => (cfg.shape === shape ? " (selected)" : "");
  const shapeWidth = (shape) => (cfg.shape === shape ? 3 : 1.6);
  const tsPick = segmented([[1, "TermStep 1"], [12, "12"], [24, "24"], ["other", "Other…"]], 1, (v) => {
    if (v === "other") { tsInput.hidden = false; tsInput.focus(); return; }
    tsInput.hidden = true;
    tsInput.value = v;
    drawCurve(v);
  }, "TermStep shown");
  const working = card({
    title: "The working",
    note: "Recovery curve first; it is what the tail is fitted to.",
    actions: [tsPick, tsInput],
    body: h("div", { class: "charts" },
      h("div", { class: "stack" }, cE),
      h("div", { class: "stack" }, cC, h("div", { class: "sparks" }, cB, cD))),
  });
  const APPLIED = "#4a3aa7";
  let applied = { available: false };
  const drawCharts = async () => {
    try { applied = await api.get(`/projects/${pid}/results/${sid}/${did}/applied`); } catch (err) { reportError(err); }
    const appliedLgd = applied.available
      ? [{ name: `Client applied (${applied.label}), implied LGD`, color: APPLIED, dash: true, pts: pts(applied.ts, applied.lgd) }] : [];
    const worstTs = R.change.indexOf(Math.min(...R.change));
    lineChart(cB, {
      title: "Change by TermStep",
      subtitle: `bp, zero at top \u00b7 lowest ${fmt.bp(Math.min(...R.change))} at TS ${ts[worstTs]}`,
      xLabel: "TermStep", size: "spark",
      series: [{ name: "Change", color: selShape.color, pts: pts(ts, R.change.map((v) => v * 10000)) }],
    });
    lineChart(cD, {
      title: "Balance factor",
      subtitle: `TermStep 1 curve \u00b7 ${fmt.lgd(cfg.balance_factor_target)} at target ${cfg.target_ts}`,
      xLabel: "TermStep", size: "spark",
      series: [{ name: "Balance factor", color: COLORS.final, pts: pts(T, L.balance_factor) }],
    });
    drawCurve(1);
    drawCompare();
  };

  let curveToken = 0;
  async function drawCurve(t) {
    const token = ++curveToken;
    try {
      const c = await api.get(`/projects/${pid}/results/${sid}/${did}/curve?ts=${t}`);
      if (token !== curveToken) return;
      // A log plot that runs to MaxBucket is mostly empty: the fitted tail is under a
      // millionth of a percent long before then. Stop where the selected shape does.
      const sel = c[cfg.shape] || [];
      let last = sel.length - 1;
      while (last > 0 && !(sel[last] > 1e-9)) last -= 1;
      const keep = Math.min(sel.length, Math.max(last + 2, (c.last_cred - c.ts + 1) * 3));
      const cut = (a) => a.slice(0, keep);
      lineChart(cE, {
        title: `RecoveryPct by month \u00b7 TermStep ${c.ts}`,
        subtitle: "Log scale. Observed to the last credible bucket, then the fitted tail, scaled to the anchor window.",
        xLabel: "Bucket (month after default)", yLog: true,
        bands: [{ from: Math.max(c.ts, c.last_cred - prm.window + 1), to: c.last_cred,
                  label: `anchor ${Math.max(c.ts, c.last_cred - prm.window + 1)}\u2013${c.last_cred}` }],
        refs: [{ x: c.last_cred, label: `Last credible ${c.last_cred}` }],
        series: [
          { name: "Observed", color: "#020205", width: 1.4, pts: pts(cut(c.bucket), cut(c.observed)) },
          { name: "Exponential" + shapeTag("exp"), color: COLORS.exp, width: shapeWidth("exp"), pts: pts(cut(c.bucket), cut(c.exp)) },
          { name: "Log-normal" + shapeTag("logn"), color: COLORS.logn, width: shapeWidth("logn"), pts: pts(cut(c.bucket), cut(c.logn)) },
          { name: "Log-logistic" + shapeTag("ll"), color: COLORS.ll, width: shapeWidth("ll"), pts: pts(cut(c.bucket), cut(c.ll)) },
          ...(c.applied ? [{ name: `Client applied (${c.applied_label})`, color: APPLIED, dash: true, pts: pts(cut(c.bucket), cut(c.applied)) }] : []),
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
    // This zip under every scenario that has been run: the comparison an analyst makes next,
    // in place of a second chart of the same curve.
    try {
      const series = await api.get(`/projects/${pid}/series`);
      const mine = series.filter((x) => x.dataset_id === did);
      const name = (s) => (matrix.scenarios.find((x) => x.id === s) || {}).name || `Scenario ${s}`;
      lineChart(cC, {
        title: "Final LGD by TermStep \u00b7 this zip, all scenarios",
        subtitle: `Own rows to TermStep ${cfg.n_obs}, derived after.`,
        xLabel: "TermStep", size: "half",
        refs: [{ x: cfg.n_obs, label: "derived \u2192" }],
        series: mine.map((x, i) => ({
          name: name(x.scenario_id),
          color: x.scenario_id === sid ? COLORS.final : COLORS.scenario[(i + 1) % COLORS.scenario.length],
          width: x.scenario_id === sid ? 2.5 : 1.4,
          dash: x.scenario_id !== sid && x.stale,
          pts: pts(x.ts, x.lgd_final),
        })),
      });
    } catch (err) { reportError(err); }
  }

  // ----------------------------------------------------------------- tables
  const sel = selShape.key;
  const lgdCol = (label, key) => ({ label, key, num: true, fmt: fmt.lgd, cls: key === sel ? "sel" : "" });
  const six = (v) => (v === null || v === undefined ? blank : v.toPrecision(6));
  // the Results sheet, column for column
  // Eighteen columns, six of which are the same quantity under a different shape. Grouped
  // headings say so, the TermStep column stays put while the rest scrolls, the shapes you are
  // not using can be switched off, and the middle of a sixty-row table is folded away.
  let shown = new Set(SHAPES.map((s) => s.shape));
  const resultsHost = h("div");
  const shapeToggles = h("div", { class: "toggles" },
    h("span", { class: "mut small" }, "Shapes shown"),
    ...SHAPES.map((s) => {
      const b = h("button", { type: "button", class: "seg-chip", "aria-pressed": "true" },
                  swatch(s.color), s.name);
      b.addEventListener("click", () => {
        if (shown.has(s.shape) && shown.size === 1) return;     // never leave none showing
        shown.has(s.shape) ? shown.delete(s.shape) : shown.add(s.shape);
        b.setAttribute("aria-pressed", String(shown.has(s.shape)));
        paintResults();
      });
      return b;
    }),
    h("span", { class: "mut small" }, "TermStep column stays frozen while scrolling."));

  const paintResults = () => {
    const per = (prefix, f) => SHAPES.filter((s) => shown.has(s.shape))
      .map((s, i) => ({ label: `${prefix} ${s.name.toLowerCase()}`, key: `${prefix.toLowerCase()}_${s.shape}`,
                        fmt: f, g: i === 0, cls: s.shape === cfg.shape ? "sel" : "" }));
    const levels = per("Level", six);
    const lgds = per("LGD", fmt.lgd);
    const cols = [
      { label: "TermStep", key: "ts", fz: true },
      { label: "Exposure at default (R)", key: "exposure", fmt: fmt.money, g: true },
      { label: "Last observed bucket", key: "last_obs" },
      { label: "Last credible bucket", key: "last_cred" },
      { label: "Anchor window starts", key: "win_start" },
      { label: "Observed recoveries in window", key: "win_sum", fmt: six },
      { label: "Observed PV to last credible", key: "obs_pv", fmt: fmt.lgd, g: true },
      { label: "Original LGD before floor", key: "lgd_orig_unfloored", fmt: fmt.lgd },
      { label: "Original (risk suite, rebuilt)", key: "lgd_orig", fmt: fmt.lgd },
      ...levels,
      ...lgds,
      { label: "LGD selected", key: "lgd_selected", fmt: fmt.lgd, cls: "sel", g: true },
      { label: "Change vs original", key: "change", fmt: fmt.bp },
      { label: "Months added", key: "months_added" },
    ];
    const groups = [
      { label: "", span: 1 },
      { label: "Exposure and window", span: 5 },
      { label: "Original", span: 3 },
      { label: "Level by shape", span: levels.length },
      { label: "LGD by shape", span: lgds.length },
      { label: "Selected", span: 3 },
    ].filter((g) => g.span > 0);
    clear(resultsHost).append(dataTable(cols, columnsToRows(R), {
      groups,
      elide: { head: 14, tail: 2,
               label: (a, b, n) => `TermSteps ${a}\u2013${b} \u00b7 ${n} rows` },
    }));
  };
  const resultsTable = () => {
    paintResults();
    return h("div", null, h("div", { class: "card-b tbar" }, shapeToggles), resultsHost);
  };
  // the LGD_Target sheet
  const lgdTable = () => dataTable([
    { label: "TermStep", key: "ts", fz: true },
    { label: "Balance factor (TermStep 1 curve)", key: "balance_factor", num: true, fmt: fmt.lgd },
    { label: "Own-row LGD (Results)", key: "lgd_own", num: true, fmt: fmt.lgd },
    { label: "Derived LGD (TermStep 1 rolled forward)", key: "lgd_derived", num: true, fmt: fmt.lgd },
    { label: "LGD before hand-over fix", key: "lgd_before_fix", num: true, fmt: fmt.lgd },
    { label: "Source", key: "source" },
    { label: "Own row less derived", key: "own_less_derived", num: true, fmt: fmt.lgd },
    { label: "Exposure at default (own rows)", key: "exposure", num: true, fmt: fmt.money },
    { label: "Credibility weight", key: "cred_weight", num: true, fmt: fmt.num },
    { label: "Ramp weight", key: "ramp_weight", num: true, fmt: fmt.num },
    { label: "Blend weight w", key: "blend_weight", num: true, fmt: fmt.num },
    { label: "Blended LGD", key: "lgd_blended", num: true, fmt: fmt.lgd },
    { label: "LGD FINAL (blend + isotonic)", key: "lgd_final", num: true, fmt: fmt.lgd, cls: "sel" },
    { label: "Isotonic adjustment (bp)", key: "iso_adjust_bp", num: true, fmt: fmt.num },
    { label: "Step after (bp)", key: "step_after_bp", num: true, fmt: fmt.num },
  ], columnsToRows(L), {
    rowClass: (r) => (r.source === "Derived" ? "derived" : ""),
    elide: { head: 16, tail: 3, label: (a, b, n) => `TermSteps ${a}\u2013${b} \u00b7 ${n} rows` },
  });
  // the Fit sheet: TermStep 1's points and their weights
  const fitTable = () => dataTable([
    { label: "Bucket b", key: "b", num: true },
    { label: "RecoveryPct, TermStep 1", key: "r", num: true, fmt: six },
    { label: "Weight (b ÷ mean b)", key: "weight", num: true, fmt: (v) => fmt.num(v, 4) },
  ], columnsToRows(pay.fit));
  const gaps = L.own_less_derived.filter((v) => v !== null && v !== undefined);
  const dims = (c, r) => ` ${c} \u00d7 ${r}`;
  const tables = card({
    title: "Tables",
    flush: true,
    actions: [
      // Excel workbooks are rebuilt from the current inputs, so they wait for a fresh run
      result.stale
        ? btn("Result (Excel)", { ico: "download", disabled: true,
                                  title: "Run the scenario again to export to Excel" })
        : btn("Result (Excel)", { ico: "download", href: `${base}/export?kind=values`,
                                  onclick: dl("Building the values workbook…") }),
      btn("CSV", { ico: "download", href: `${base}/export?kind=csv&table=results`,
                   title: "Results by TermStep", onclick: dl("Preparing the CSV…") }),
      btn("All cohorts", { ico: "download", href: `/api/projects/${pid}/export/results?scenario_id=${sid}`,
                           title: "One workbook with these tables for every cohort under this scenario",
                           onclick: dl(`Building the all-cohorts workbook for ${scenario.name}…`) }),
    ],
    body: tabs([
      { label: `LGD to Target${dims(7, L.ts.length)}`, render: () => h("div", { class: "card-b" },
          facts([["Own row less derived", gaps.length
                    ? `${fmt.signed(Math.min(...gaps))} to ${fmt.signed(Math.max(...gaps))}` : blank],
                 [`Balance factor at TermStep ${cfg.target_ts}`, fmt.lgd(cfg.balance_factor_target)]]),
          h("div", { class: "small" }, " "), lgdTable()) },
      { label: `Results by TermStep${dims(18, R.ts.length)}`, render: resultsTable },
      { label: `Fit${dims(3, pay.fit.b.length)}`, render: fitTable },
      { label: "Parameters used" + dims(3, FIELDS.length), render: () => paramTable(prm) },
    ]),
  });

  const assistant = (await assistantEnabled())
    ? assistantPanel({ pid, view: `the results of zip ${dataset.name} (category ${dataset.category}) under scenario ${scenario.name}`,
                       canApply: canEdit, onApplied: ctx.route }) : null;
  return {
    trail,
    node: h("div", { class: "page" }, head, notices, summitCard, shapeParams, working, tables, assistant),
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
