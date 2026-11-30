// Project home: the scenario-by-zip matrix, the zips and the scenarios.

import { api } from "./api.js";
import { h, clear, toast, reportError, openDialog, confirmDialog, field, fmt, dataTable,
         structureCell, card, btn, iconBtn, icon, pill, segmented, notice } from "./ui.js";
import { SHAPES, vintageText } from "./params.js";
import { COLORS } from "./chart.js";
import { applyFilters, compareBlock, filterBar, loadView, saveView } from "./compare.js";
import { assistantEnabled, assistantPanel } from "./assistant.js";

export function statusChip(cell) {
  if (cell.status === "none") return h("span", { class: "chip" }, "Not run");
  if (cell.status === "error") return h("span", { class: "chip error", title: cell.error }, "Error");
  if (cell.stale) return h("span", { class: "chip stale", title: "Inputs changed since this was run" }, "Out of date");
  return null;
}

export async function projectView(pid, ctx) {
  const [project, matrix, scenarios, series] = await Promise.all([
    api.get(`/projects/${pid}`), api.get(`/projects/${pid}/matrix`), api.get(`/projects/${pid}/scenarios`),
    api.get(`/projects/${pid}/series`)]);
  const canEdit = project.role !== "viewer";
  const refresh = ctx.route;
  let view = loadView(pid);

  // ------------------------------------------------------------------ matrix
  // Rows are cohorts and columns scenarios, or the other way round (Pivot). Filters hide
  // cohorts or scenarios from the matrix and the comparison chart alike.
  const cells = new Map(matrix.cells.map((c) => [`${c.scenario_id}:${c.dataset_id}`, c]));
  const matrixHost = h("div");
  const compareHost = h("div");
  const filterHost = h("div");

  // The matrix is the working size of this app: seven zips by five to ten scenarios, around
  // seventy cells. Each cell carries only what a scan needs — how far the LGD moved, in basis
  // points, against a bar for the size of the move — and the detail that used to crowd every
  // cell moves to one panel beside the grid, driven by hover and by the keyboard.
  const SHAPE_COLOR = { exp: COLORS.exp, logn: COLORS.logn, ll: COLORS.ll };
  const detail = h("div", { class: "box" });
  let lead = view.lead === "lgd" ? "lgd" : "bp";

  const biggestChange = () => Math.max(0.0001, ...matrix.cells
    .filter((c) => c.status === "ok" && c.summary)
    .map((c) => Math.abs(c.summary.change || 0)));

  const showDetail = (s, d, c) => {
    const sm = (c && c.summary) || {};
    clear(detail);
    if (!c || c.status !== "ok") {
      detail.append(h("div", { class: "hd" }, h("b", null, d.name), h("div", { class: "mut small" }, s.name)),
        h("div", { class: "bd" }, h("div", { class: "mut" },
          c && c.status === "error" ? c.error : "This scenario has not been run for this zip.")));
      return;
    }
    detail.append(
      h("div", { class: "hd" }, h("b", null, d.name), h("div", { class: "mut small" }, s.name)),
      h("div", { class: "bd" },
        h("div", { class: "ctx" },
          h("span", null, "Selected LGD"), h("span", { class: "mxlegend" }, "Change")),
        h("div", { class: "ctx" },
          h("span", { class: "lgd" }, fmt.lgd7(sm.lgd_selected)),
          h("span", { class: "lgd" }, fmt.bp(sm.change))),
        h("div", { class: "mut small" },
          "Original ", fmt.lgd7(sm.lgd_orig), " \u00b7 shape ", swatchFor(sm.shape), " ", sm.shape_label),
        sm.vintages ? h("div", { class: "mut small" }, "Vintages ", sm.vintages) : null,
        h("div", null, sm.status === "READY"
          ? h("span", { class: "pill p-ready" }, "READY")
          : h("span", { class: "pill p-att" }, "ATTENTION"),
          h("span", { class: "mut small" }, sm.status === "READY"
            ? " All three checks pass" : " One or more checks need a look")),
        btn("Open result", { kind: "primary", ico: "open_in_full",
                             href: `#/p/${pid}/zip/${d.id}/${s.id}` })));
  };

  function swatchFor(shape) {
    const e = h("span", { class: "sw" });
    e.style.background = SHAPE_COLOR[shape] || COLORS.file;
    return e;
  }

  const cellNode = (s, d, scale) => {
    const c = cells.get(`${s.id}:${d.id}`);
    const sm = c.summary || {};
    const td = h("td");
    if (c.status !== "ok") {
      const why = c.status === "error" ? "error" : "not run";
      const box = h("div", { class: "cell none" },
        h("div", { class: "l1" }, "\u2014",
          c.status === "error" ? h("span", { class: "tag err" }, "ERROR") : null),
        h("div", { class: "l2" }, c.status === "error" ? "no result" : "not run"));
      box.title = c.status === "error" ? c.error : "";
      void why;
      td.append(box);
      return td;
    }
    const attention = sm.status === "ATTENTION";
    const box = h("button", {
      class: "cell" + (attention ? " att" : "") + (c.stale ? " stale" : ""),
      type: "button",
      onclick: () => { location.hash = `#/p/${pid}/zip/${d.id}/${s.id}`; },
      onmouseenter: () => showDetail(s, d, c),
      onfocus: () => showDetail(s, d, c),
    });
    const tag = c.legacy ? ["stale", "LEGACY", "Computed with an earlier version of the model"]
      : c.stale ? ["stale", "STALE", "Inputs changed after this run; re-run to export"]
      : attention ? ["att", "ATTN", "A check on this run needs a look"]
      : c.has_override ? ["ovr", "OVR", "This zip has its own value for a setting"] : null;
    const first = lead === "bp" ? fmt.bp(sm.change) : fmt.lgd(sm.lgd_selected);
    const second = lead === "bp" ? fmt.lgd(sm.lgd_selected) : fmt.bp(sm.change);
    box.append(
      h("div", { class: "l1" }, swatchFor(sm.shape), first,
        tag ? h("span", { class: "tag " + tag[0], title: tag[2] }, tag[1]) : null),
      h("div", { class: "l2" }, second));
    const bar = h("div", { class: "bar" }, h("i"));
    bar.firstChild.style.width = Math.min(100, (Math.abs(sm.change || 0) / scale) * 100) + "%";
    box.append(bar);
    box.title = `${d.name} under ${s.name}: ${fmt.lgd7(sm.lgd_selected)}, ${fmt.bp(sm.change)} vs original`;
    td.append(box);
    return td;
  };

  // arrow keys walk the grid, Enter opens: seventy cells is too many to reach by tabbing
  const gridKeys = (ev) => {
    const keys = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };
    const step = keys[ev.key];
    if (!step) return;
    const cellsList = [...matrixHost.querySelectorAll("tbody tr")].map((tr) => [...tr.querySelectorAll(".cell")]);
    for (let r = 0; r < cellsList.length; r++) {
      const col = cellsList[r].indexOf(document.activeElement);
      if (col < 0) continue;
      const tr = cellsList[r + step[0]];
      const next = tr ? tr[col + step[1]] : undefined;
      if (next) { ev.preventDefault(); next.focus(); }
      return;
    }
  };

  const drawMatrix = () => {
    clear(matrixHost);
    const { datasets, scenarios: scns } = applyFilters(view, matrix.datasets, matrix.scenarios);
    if (!matrix.datasets.length || !matrix.scenarios.length) {
      matrixHost.append(h("p", { class: "empty" },
        !matrix.datasets.length ? "Upload the debug zips below to begin." : "Create a scenario below, then run it to fill this table."));
      return;
    }
    if (!datasets.length || !scns.length) {
      matrixHost.append(h("p", { class: "empty" }, "Everything is filtered out. Tick a cohort and a scenario above."));
      return;
    }
    const scale = biggestChange();
    const pivot = view.pivot === true;        // true: scenarios down the side, cohorts across
    const rowItems = pivot ? scns : datasets, colItems = pivot ? datasets : scns;
    const rowLink = (it) => pivot ? h("a", { href: `#/p/${pid}/scenario/${it.id}` }, it.name)
      : h("div", null, h("a", { href: `#/p/${pid}/zip/${it.id}` }, it.name),
          h("div", { class: "mut small" }, it.category ? `Category ${it.category}` : "No category"));
    const colLink = (it) => pivot ? h("a", { href: `#/p/${pid}/zip/${it.id}` }, it.name + (it.category ? ` (${it.category})` : ""))
      : h("a", { href: `#/p/${pid}/scenario/${it.id}` }, it.name);
    const thead = h("thead", null, h("tr", null, h("th", { class: "rh" }, pivot ? "Scenario" : "Zip"),
      colItems.map((it) => h("th", null, colLink(it)))));
    const tbody = h("tbody");
    for (const r of rowItems) {
      const tr = h("tr", null, h("th", { class: "rh" }, rowLink(r)));
      for (const c of colItems) tr.append(pivot ? cellNode(r, c, scale) : cellNode(c, r, scale));
      tbody.append(tr);
    }
    const table = h("table", { class: "mx" }, thead, tbody);
    table.addEventListener("keydown", gridKeys);
    matrixHost.append(h("div", { class: "mxwrap" },
      h("div", { class: "mxscroll" }, table),
      h("div", { class: "mxside" }, detail,
        h("div", { class: "hint" },
          "Arrow keys move between cells; Enter opens. Hover or focus a cell to see it here."))));
    // the panel starts on the first cell that has a result, so it is never empty
    const firstOk = pivot
      ? rowItems.flatMap((r) => colItems.map((c) => [r, c])).find(([r, c]) => (cells.get(`${r.id}:${c.id}`) || {}).status === "ok")
      : rowItems.flatMap((r) => colItems.map((c) => [c, r])).find(([s, d]) => (cells.get(`${s.id}:${d.id}`) || {}).status === "ok");
    if (firstOk) showDetail(firstOk[0], firstOk[1], cells.get(`${firstOk[0].id}:${firstOk[1].id}`));
  };
  const drawCompare = () => {
    clear(compareHost);
    const { datasets, scenarios: scns } = applyFilters(view, matrix.datasets, matrix.scenarios);
    if (!datasets.length || !scns.length || !series.length) return;
    const block = compareBlock({ pid, datasets, scenarios: scns, series, view,
      onView: (v) => { view = { ...view, ...v }; saveView(pid, view); } });
    compareHost.append(block.node);
    block.draw();
  };
  const onFilter = (v) => { view = { ...view, ...v }; saveView(pid, view); drawMatrix(); drawCompare(); };
  const pivotSeg = segmented([[false, "Zips down"], [true, "Scenarios down"]], view.pivot === true,
    (v) => { view = { ...view, pivot: v }; saveView(pid, view); drawMatrix(); }, "Matrix orientation");
  const leadSeg = segmented([["bp", "Change bp"], ["lgd", "LGD first"]], lead,
    (v) => { lead = v; view = { ...view, lead: v }; saveView(pid, view); drawMatrix(); }, "What each cell leads with");
  const mxLegend = h("div", { class: "mxlegend" },
    h("span", null, swatchFor("exp"), " exp"), h("span", null, swatchFor("logn"), " logn"),
    h("span", null, swatchFor("ll"), " ll"),
    h("span", { class: "nw" }, h("span", { class: "tag att" }, "ATTN"), " weaker number"),
    h("span", { class: "nw" }, h("span", { class: "tag stale" }, "STALE"), " re-run to export"),
    h("span", { class: "nw" }, h("span", { class: "tag ovr" }, "OVR"), " zip override"),
    h("span", null, "\u2014 not run"));
  if (matrix.datasets.length && matrix.scenarios.length) {
    filterHost.append(filterBar(pid, matrix.datasets, matrix.scenarios, view, onFilter));
  }
  drawMatrix();
  const matrixNode = h("div", null, filterHost, matrixHost);
  const runAll = async (b) => {
    b.disabled = true;
    b.lastChild.textContent = "Running…";
    try {
      const r = await api.post(`/projects/${pid}/run-all`);
      toast(`${r.ok} run${r.ok === 1 ? "" : "s"} completed` + (r.errors ? `, ${r.errors} with errors` : ""), r.errors > 0);
      refresh();
    } catch (err) { reportError(err); btn.disabled = false; btn.textContent = "Run all scenarios"; }
  };

  // -------------------------------------------------------------------- zips
  const uploads = h("ul", { class: "uploads" });
  const input = h("input", { type: "file", accept: ".zip", multiple: true });
  const drop = h("div", { class: "drop", tabindex: "0", role: "button" },
    "Drop debug zips here, or click to choose. Several at once is fine. runoff_triangle.csv and debug.json are read, as the workbook reads them. " +
    "Dropping a zip that is already in the project replaces it in place, keeping its name and its per-zip values.", input);
  const send = async (files) => {
    const list = [...files].filter((f) => f.name.toLowerCase().endsWith(".zip"));
    if (!list.length) return toast("Choose .zip files", true);
    drop.classList.add("busy");
    clear(uploads);
    let any = false;
    for (const file of list) {                       // one request per file, so one slow zip does not hold the rest
      const li = h("li", null, h("span", null, file.name), h("span", null, "Uploading…"));
      uploads.append(li);
      const form = new FormData();
      form.append("files", file);
      try {
        const [out] = await api.upload(`/projects/${pid}/datasets`, form);
        li.className = out.ok ? "good" : "bad";
        const pf = out.ok ? out.dataset.profile : null;
        const struct = pf && !pf.structure_ok ? `, the run-off data cannot be used: ${pf.structure_problem}` : "";
        li.lastChild.textContent = out.ok
          ? `${out.updated ? "Updated in place" : "Added as " + out.dataset.name}: ${pf.cohort_count} vintages ` +
            `${pf.cohort_first} to ${pf.cohort_last}, last bucket ${pf.last_bucket}, data to ${pf.report_month_data}, ` +
            `rate ${fmt.pct(pf.rate_in_file)}${struct}`
          : out.error;
        any = any || out.ok;
      } catch (err) {
        li.className = "bad";
        li.lastChild.textContent = err.message;
      }
    }
    drop.classList.remove("busy");
    if (any) { toast("Upload finished"); setTimeout(refresh, 1200); }
  };
  if (canEdit) {
    drop.addEventListener("click", () => input.click());
    drop.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); input.click(); } });
    input.addEventListener("change", () => send(input.files));
    drop.addEventListener("dragover", (ev) => { ev.preventDefault(); drop.classList.add("over"); });
    drop.addEventListener("dragleave", () => drop.classList.remove("over"));
    drop.addEventListener("drop", (ev) => { ev.preventDefault(); drop.classList.remove("over"); send(ev.dataTransfer.files); });
  }
  const editZip = (d) => {
    const name = h("input", { type: "text", value: d.name });
    const cat = h("input", { type: "text", value: d.category });
    openDialog({
      title: `Edit ${d.name}`,
      body: h("div", null, field("Name", name),
        field("Category", cat, "Matches the zip to the client's applied curve of the same label on the comparison charts.")),
      actions: [{ label: "Cancel" }, { label: "Save changes", kind: "primary",
        run: async () => { await api.patch(`/projects/${pid}/datasets/${d.id}`, { name: name.value, category: cat.value }); toast("Saved"); refresh(); } }],
    });
  };
  const deleteZip = (d) => confirmDialog(`Delete ${d.name}?`,
    "Its stored data, overrides and results in every scenario are deleted. The original zip is not kept, so it would have to be uploaded again.",
    "Delete zip", async () => { await api.del(`/projects/${pid}/datasets/${d.id}`); toast("Deleted"); refresh(); });
  const zipTable = project.datasets.length ? dataTable([
    { label: "Zip", key: "name", fmt: (v, d) => h("div", null, h("a", { href: `#/p/${pid}/zip/${d.id}` }, v), h("div", { class: "small muted" }, d.filename)) },
    { label: "Category", key: "category" },
    { label: "Rows", key: "profile", num: true, fmt: (p) => fmt.int(p.rows) },
    { label: "Last bucket", key: "profile", num: true, fmt: (p) => p.last_bucket },
    { label: "Rate in file", key: "profile", num: true, fmt: (p) => fmt.pct(p.rate_in_file) },
    { label: "Opening exposure", key: "profile", num: true, fmt: (p) => fmt.moneyShort(p.opening_exposure) },
    { label: "Last month in the data", key: "profile", fmt: (p) => p.report_month_data },
    { label: "LGD window", key: "parameters", fmt: (p) => (p.LgdMinDate ? `${p.LgdMinDate} to ${p.LgdMaxDate}` : "–") },
    { label: "Vintages", key: "profile", fmt: (p) => `${p.cohort_first} to ${p.cohort_last} (${p.cohort_count})` },
    { label: "Run-off structure", key: "profile", fmt: (p) => structureCell(p) },
    ...(canEdit ? [{ label: "", key: "id", fmt: (_, d) => h("div", { class: "actions" },
        iconBtn("edit", { title: "Edit this zip", onclick: () => editZip(d) }),
        iconBtn("delete", { title: "Delete this zip", onclick: () => deleteZip(d) })) }] : []),
  ], project.datasets, { plain: true }) : h("p", { class: "empty" }, "No zips yet.");

  // --------------------------------------------------------------- scenarios
  const newScenario = () => {
    const name = h("input", { type: "text", placeholder: "Base – exponential" });
    const desc = h("textarea", { rows: 2 });
    openDialog({
      title: "New scenario",
      body: h("div", null, field("Name", name), field("Description", desc, "Optional."),
        h("p", { class: "muted small" }, "It starts with the workbook's defaults: log-normal tail, all vintages, Target TermStep 300, MaxBucket 420, anchor window 12, fit from month 24, MinExposure R100m. You set the parameters on the next page.")),
      actions: [{ label: "Cancel" }, { label: "Create scenario", kind: "primary",
        run: async () => {
          const s = await api.post(`/projects/${pid}/scenarios`, { name: name.value, description: desc.value });
          location.hash = `#/p/${pid}/scenario/${s.id}`;
        } }],
    });
  };
  const clone = (sc) => {
    const name = h("input", { type: "text", value: sc.name + " copy" });
    openDialog({
      title: `Copy ${sc.name}`,
      body: field("Name of the copy", name, "Parameters and per-zip overrides are copied."),
      actions: [{ label: "Cancel" }, { label: "Copy scenario", kind: "primary",
        run: async () => { const s = await api.post(`/projects/${pid}/scenarios/${sc.id}/clone`, { name: name.value }); location.hash = `#/p/${pid}/scenario/${s.id}`; } }],
    });
  };
  const runOne = async (sc, btn) => {
    btn.disabled = true;
    try {
      const out = await api.post(`/projects/${pid}/scenarios/${sc.id}/run`, {});
      const bad = out.filter((o) => o.status === "error").length;
      toast(`${sc.name}: ${out.length - bad} of ${out.length} zips run` + (bad ? `, ${bad} with errors` : ""), bad > 0);
      refresh();
    } catch (err) { reportError(err); btn.disabled = false; }
  };
  const delScenario = (sc) => confirmDialog(`Delete ${sc.name}?`, "The scenario, its overrides and its results are deleted.",
    "Delete scenario", async () => { await api.del(`/projects/${pid}/scenarios/${sc.id}`); toast("Deleted"); refresh(); });
  const scTable = scenarios.length ? dataTable([
    { label: "Scenario", key: "name", fmt: (v, s) => h("div", null, h("a", { href: `#/p/${pid}/scenario/${s.id}` }, v),
        s.description ? h("div", { class: "small muted" }, s.description) : null) },
    { label: "Tail shape", key: "params", fmt: (p) => SHAPES[p.shape] },
    { label: "Vintages", key: "params", fmt: (p) => vintageText(p) + (p.report_date ? `, to ${p.report_date}` : "") },
    { label: "Target / MaxBucket", key: "params", num: true, fmt: (p) => `${p.target_ts} / ${p.max_bucket}` },
    { label: "MinExposure", key: "params", num: true, fmt: (p) => fmt.moneyShort(p.min_exposure) },
    { label: "Overrides", key: "overrides", num: true, fmt: (o) => Object.keys(o).length || "–" },
    { label: "Results for every cohort", key: "id", fmt: (_, s) => {
        const ran = matrix.cells.some((c) => c.scenario_id === s.id && c.status === "ok");
        if (!ran) return h("span", { class: "muted small" }, "Run the scenario first");
        const dl = (bundle, label) => (ev) => { ev.preventDefault(); api.download(ev.currentTarget.href, label).catch(reportError); };
        return h("div", { class: "actions" },
          btn("All cohorts", { ico: "download", href: `/api/projects/${pid}/export/results?scenario_id=${s.id}`,
            title: "One workbook: every cohort's Results and LGD-to-Target tables, parameters and checks",
            onclick: dl("xlsx", `Building the all-cohorts workbook for ${s.name}…`) }),
          btn("Workbooks (zip)", { ico: "download", href: `/api/projects/${pid}/export/results?scenario_id=${s.id}&bundle=zip`,
            title: "A zip holding each cohort's values workbook",
            onclick: dl("zip", `Building a values workbook for every cohort under ${s.name}…`) }));
      } },
    ...(canEdit ? [{ label: "", key: "id", fmt: (_, s) => {
        const run = btn("Run", { kind: "primary", ico: "play_arrow" });
        run.addEventListener("click", () => runOne(s, run));
        return h("div", { class: "actions" }, run,
          iconBtn("save", { title: "Copy this scenario", onclick: () => clone(s) }),
          iconBtn("delete", { title: "Delete this scenario", onclick: () => delScenario(s) }));
      } }] : []),
  ], scenarios, { plain: true }) : h("p", { class: "empty" }, "No scenarios yet. A scenario is a named set of parameters that runs against every zip.");

  const outstanding = matrix.cells.filter((c) => c.status !== "ok" || c.stale || c.legacy).length;
  const total = matrix.datasets.length * matrix.scenarios.length;
  const runAllBtn = btn(outstanding ? `Run ${outstanding} stale or not run` : "Run all scenarios",
                        { kind: "primary", ico: "play_arrow" });
  runAllBtn.addEventListener("click", () => runAll(runAllBtn));

  const assistant = (await assistantEnabled())
    ? assistantPanel({ pid, view: `the project page of ${project.name}`, canApply: canEdit, onApplied: refresh }) : null;

  return {
    after: drawCompare,
    trail: [{ label: "Projects", href: "#/projects" }, { label: project.name }],
    node: h("div", null,
      project.legacy_results ? h("p", { class: "notice" }, "The app has been brought in line with the V1 workbook. " +
        `Results from the earlier model are out of date and need running again (${project.legacy_results} result${project.legacy_results === 1 ? "" : "s"}).`) : null,
      h("div", { class: "pagehead" },
        h("div", null,
          h("div", { class: "over" }, `Project · ${project.role}`),
          h("h1", null, project.name),
          h("div", { class: "sub" },
            [project.description,
             `${matrix.datasets.length} zip${matrix.datasets.length === 1 ? "" : "s"}`,
             `${matrix.scenarios.length} scenario${matrix.scenarios.length === 1 ? "" : "s"}`,
             total ? `${total - outstanding} of ${total} results current` : null,
            ].filter(Boolean).join(" · "))),
        h("div", { class: "actions" },
          btn("Members and curves", { kind: "ghost", ico: "group", href: `#/p/${pid}/settings` }),
          matrix.cells.length ? btn("Summary (Excel)", { ico: "download", href: `/api/projects/${pid}/export/summary`,
            onclick: (ev) => { ev.preventDefault(); api.download(ev.currentTarget.href, "Building the summary workbook: every zip and scenario. This takes up to a minute…").catch(reportError); } }) : null,
          canEdit && matrix.datasets.length && matrix.scenarios.length ? runAllBtn : null)),
      card({
        title: "Exposure-weighted selected LGD",
        note: "Cell: change vs original in basis points \u00b7 LGD below \u00b7 bar = size of the change",
        actions: matrix.datasets.length && matrix.scenarios.length ? [pivotSeg, leadSeg] : [],
        body: h("div", null, mxLegend, filterHost, matrixHost),
      }),
      series.length ? card({ title: "Compare final LGD by TermStep", body: compareHost }) : null,
      h("section", { class: "block" },
        h("header", null, h("h2", null, "Zips")),
        zipTable, canEdit ? h("div", { style: null }, h("div", { class: "small" }, " "), drop, uploads) : null),
      h("section", { class: "block" },
        h("header", null, h("h2", null, "Scenarios"),
          canEdit ? btn("New scenario", { kind: "primary", ico: "add", onclick: newScenario }) : null),
        scTable),
      assistant),
  };
}
