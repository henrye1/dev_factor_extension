// Project home: the scenario-by-zip matrix, the zips and the scenarios.

import { api } from "./api.js";
import { h, clear, toast, reportError, openDialog, confirmDialog, field, fmt, dataTable,
         card, btn, iconBtn, icon, menu, menuItems, pill, segmented, notice } from "./ui.js";
import { SHAPES } from "./params.js";
import { COLORS } from "./chart.js";
import { applyFilters, compareBlock, filterChips, loadView, saveView } from "./compare.js";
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
  const detail = h("section", { class: "card" });
  let lead = view.lead === "lgd" ? "lgd" : "bp";

  // the headline is the LGD after the hand-over fix; a result stored before the fix has only
  // the selected shape, and is marked out of date until it is run again
  const headline = (sm) => (sm.lgd_final_avg == null ? sm.lgd_selected : sm.lgd_final_avg);

  const biggestChange = () => Math.max(0.0001, ...matrix.cells
    .filter((c) => c.status === "ok" && c.summary)
    .map((c) => Math.abs(c.summary.change || 0)));

  const showDetail = (s, d, c) => {
    const sm = (c && c.summary) || {};
    clear(detail);
    const head = h("div", { class: "card-h" }, h("h3", null, d.name), h("span", { class: "note" }, s.name));
    if (!c || c.status !== "ok") {
      detail.append(head, h("div", { class: "card-b" }, h("div", { class: "mut" },
        c && c.status === "error" ? c.error : "This scenario has not been run for this zip.")));
      return;
    }
    detail.append(head,
      h("div", { class: "card-b" },
        // the number and its change read as a pair: one against each edge of the panel
        h("div", { class: "pair" },
          h("div", null, h("div", { class: "cap" }, "Final LGD"),
            h("div", { class: "lgd" }, fmt.lgd7(headline(sm)))),
          h("div", { class: "r" }, h("div", { class: "cap" }, "Change"),
            h("div", { class: "chg" }, fmt.bp(sm.change)))),
        h("div", { class: "mut small" },
          "Original ", fmt.lgd7(sm.lgd_orig), " \u00b7 shape ", swatchFor(sm.shape), " ", sm.shape_label),
        h("div", { class: "stat" }, sm.status === "READY"
          ? h("span", { class: "pill p-ready" }, "READY")
          : h("span", { class: "pill p-att" }, "ATTENTION"),
          h("span", { class: "mut small" }, sm.status === "READY"
            ? "All three checks pass" : "One or more checks need a look")),
        btn("Open result", { kind: "primary", ico: "open_in_full",
                             href: `#/p/${pid}/zip/${d.id}/${s.id}` })));
  };

  function swatchFor(shape) {
    const e = h("span", { class: "sw" });
    e.style.background = SHAPE_COLOR[shape] || COLORS.file;
    return e;
  }

  const markCurrent = (box, s, d, c) => {
    const was = matrixHost.querySelector(".cell.on");
    if (was) was.classList.remove("on");
    box.classList.add("on");
    showDetail(s, d, c);
  };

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
      onmouseenter: () => markCurrent(box, s, d, c),
      onfocus: () => markCurrent(box, s, d, c),
    });
    const tag = c.legacy ? ["stale", "LEGACY", "Computed with an earlier version of the model"]
      : c.stale ? ["stale", "STALE", "Inputs changed after this run; re-run to export"]
      : attention ? ["att", "ATTN", "A check on this run needs a look"] : null;
    // five decimals: the fourth is where two scenarios on the same zip part company
    const first = lead === "bp" ? fmt.bp(sm.change) : fmt.lgd5(headline(sm));
    const second = lead === "bp" ? fmt.lgd5(headline(sm)) : fmt.bp(sm.change);
    const ovr = c.has_override
      ? h("span", { class: "tag ovr", title: "This zip has its own value for a setting" }, "OVR") : null;
    box.append(
      h("div", { class: "l1" }, swatchFor(sm.shape), h("span", { class: "v" }, first),
        tag ? h("span", { class: "tag " + tag[0], title: tag[2] }, tag[1]) : null),
      h("div", { class: "l2" }, h("span", null, second), ovr));
    const bar = h("div", { class: "bar" }, h("i"));
    bar.firstChild.style.width = Math.min(100, (Math.abs(sm.change || 0) / scale) * 100) + "%";
    box.append(bar);
    box.title = `${d.name} under ${s.name}: ${fmt.lgd7(headline(sm))}, ${fmt.bp(sm.change)} vs original`;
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

  const scMeta = new Map(scenarios.map((sc) => [sc.id, sc]));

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
    // A scenario is named by its shape and its vintage window, so the heading carries both:
    // the swatch ties the column to the lines on the chart below, the tag to the years it keeps.
    const scHead = (it) => {
      const prm = (scMeta.get(it.id) || {}).params || {};
      return h("span", null, swatchFor(prm.shape), " ", it.name,
        prm.vintage_years ? h("span", { class: "mut" }, ` ${prm.vintage_years}y`) : null);
    };
    const zipHead = (it) => h("span", null, it.name);
    const rowLink = (it) => (pivot ? scHead(it) : zipHead(it));
    const colLink = (it) => (pivot ? zipHead(it) : scHead(it));
    const thead = h("thead", null, h("tr", null, h("th", { class: "rh" }, pivot ? "Scenario" : "Zip"),
      colItems.map((it) => h("th", null, colLink(it)))));
    const tbody = h("tbody");
    for (const r of rowItems) {
      const tr = h("tr", null, h("th", { class: "rh" }, rowLink(r)));
      for (const c of colItems) tr.append(pivot ? cellNode(r, c, scale) : cellNode(c, r, scale));
      tbody.append(tr);
    }
    const table = h("table", { class: "mx" }, thead, tbody);
    table.style.minWidth = (110 + colItems.length * 90) + "px";
    table.style.maxWidth = (110 + colItems.length * 155) + "px";
    table.addEventListener("keydown", gridKeys);
    matrixHost.append(h("div", { class: "mxwrap" },
      h("div", { class: "mxscroll" }, table),
      h("aside", { class: "mxside" }, detail,
        h("div", { class: "hint" },
          "Arrow keys move between cells; Enter opens. Hover or focus a cell to see it here."))));
    // the panel starts on the first cell that has a result, so it is never empty
    const firstOk = pivot
      ? rowItems.flatMap((r) => colItems.map((c) => [r, c])).find(([r, c]) => (cells.get(`${r.id}:${c.id}`) || {}).status === "ok")
      : rowItems.flatMap((r) => colItems.map((c) => [c, r])).find(([s, d]) => (cells.get(`${s.id}:${d.id}`) || {}).status === "ok");
    if (firstOk) {
      const box = matrixHost.querySelector(".cell:not(.none)");
      if (box) box.classList.add("on");
      showDetail(firstOk[0], firstOk[1], cells.get(`${firstOk[0].id}:${firstOk[1].id}`));
    }
  };
  const compareCtl = h("div", { class: "acts" });
  const drawCompare = () => {
    clear(compareHost);
    clear(compareCtl);
    const { datasets, scenarios: scns } = applyFilters(view, matrix.datasets, matrix.scenarios);
    if (!datasets.length || !scns.length || !series.length) return;
    const block = compareBlock({ pid, datasets, scenarios: scns, series, view,
      onView: (v) => { view = { ...view, ...v }; saveView(pid, view); } });
    compareCtl.append(...block.controls);     // the switches belong in the card's own header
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
    const [zipChip, scenChip] = filterChips(matrix.datasets, matrix.scenarios, view, onFilter);
    filterHost.append(h("div", { class: "showbar" },
      h("span", { class: "lbl" }, "Show"), zipChip, scenChip, mxLegend));
  } else {
    filterHost.append(h("div", { class: "showbar" }, mxLegend));
  }
  drawMatrix();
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
    icon("upload_file", { size: 28 }),
    h("div", { class: "grow" },
      h("b", null, "Drop debug zips here"), " ", h("span", { class: "mut" }, "or"), " ",
      h("span", { class: "link" }, "choose files"),
      h("div", { class: "lbl", title: "A zip already in the project is replaced in place, "
                 + "keeping its name and its per-zip values." },
        "Several at once. Each is checked for run-off structure on upload.")),
    input);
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
  // Half the page wide, so only what tells one zip from another: the LGD window and the file
  // name are on the zip's own page, a click away, and the run-off problem gets its own line.
  const zipTable = project.datasets.length ? dataTable([
    { label: "Name", key: "name", num: false, fz: true,
      fmt: (v, d) => h("a", { href: `#/p/${pid}/zip/${d.id}`, title: d.filename }, v) },
    { label: "Category", key: "category", num: false },
    { label: "Rows", key: "profile", fmt: (pf) => fmt.int(pf.rows) },
    { label: "Last bucket", key: "profile", fmt: (pf) => pf.last_bucket },
    { label: "Rate", key: "profile", fmt: (pf) => fmt.pct(pf.rate_in_file) },
    { label: "Opening exp.", key: "profile", fmt: (pf) => fmt.moneyShort(pf.opening_exposure) },
    { label: "Data end", key: "profile", fmt: (pf) => pf.report_month_data },
    { label: "Vintages", key: "profile",
      fmt: (pf) => `${pf.cohort_count} \u00b7 ${pf.cohort_first}\u2026` },
    { label: "Run-off", key: "profile", num: false,
      fmt: (pf) => (pf.structure_ok === false ? pill("Broken", "err") : pill("OK", "ready")) },
    ...(canEdit ? [{ label: "", key: "id", fmt: (_, d) => h("div", { class: "rowacts" },
        iconBtn("edit", { title: `Edit ${d.name}`, onclick: () => editZip(d) }),
        iconBtn("more_horiz", { title: `More for ${d.name}`,
          onclick: (ev) => menu(ev.currentTarget, menuItems([
            { label: "Open this zip", ico: "open_in_full", href: `#/p/${pid}/zip/${d.id}` },
            { label: "Delete zip", ico: "delete", danger: true, onclick: () => deleteZip(d) },
          ]), { align: "right", width: 190 }) })) }] : []),
  ], project.datasets, { plain: true,
    rowNote: (d) => (d.profile && d.profile.structure_ok === false
      ? h("span", null, icon("error", { size: 16 }), " ", `${d.name}: ${d.profile.structure_problem}`)
      : null),
    elide: { head: 6, tail: 0, label: (a, b, n) => `\u2026 ${n} more zips` },
  }) : h("p", { class: "empty" }, "No zips yet.");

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
  // How a scenario's results stand across every zip, in one phrase: current is the only state
  // that can be exported, so anything else is named and counted rather than left to be found.
  const resultsFor = (sid) => {
    const mine = matrix.cells.filter((c) => c.scenario_id === sid);
    const n = { current: 0, stale: 0, attention: 0, error: 0, none: 0 };
    for (const c of mine) {
      if (c.status === "none") n.none += 1;
      else if (c.status === "error") n.error += 1;
      else if (c.stale || c.legacy) n.stale += 1;
      else if ((c.summary || {}).status === "ATTENTION") n.attention += 1;
      else n.current += 1;
    }
    const parts = [];
    if (n.current) parts.push(h("span", null, `${n.current} current`));
    if (n.attention) parts.push(h("span", { class: "warn" }, `${n.attention} attention`));
    if (n.stale) parts.push(h("span", { class: "warn" }, `${n.stale} stale`));
    if (n.error) parts.push(h("span", { class: "bad" }, `${n.error} error`));
    if (n.none) parts.push(h("span", { class: "mut" }, `${n.none} not run`));
    if (!parts.length) return h("span", { class: "mut" }, "\u2014");
    return h("span", { class: "res" }, parts.flatMap((x, i) => (i ? [" \u00b7 ", x] : [x])));
  };
  const dl = (label) => (ev) => {
    ev.preventDefault();
    api.download(ev.currentTarget.href, label).catch(reportError);
  };
  const scTable = scenarios.length ? dataTable([
    { label: "Name", key: "name", num: false, fz: true,
      fmt: (v, sc) => h("a", { href: `#/p/${pid}/scenario/${sc.id}`, title: sc.description || null }, v) },
    { label: "Shape", key: "params", num: false,
      fmt: (prm) => h("span", null, swatchFor(prm.shape), " ", prm.shape, h("span", { class: "vh" }, SHAPES[prm.shape])) },
    { label: "Vintages", key: "params",
      fmt: (prm) => (prm.vintage_years ? `${prm.vintage_years}y` : "all") },
    { label: "Target / Max", key: "params", fmt: (prm) => `${prm.target_ts} / ${prm.max_bucket}` },
    { label: "MinExp.", key: "params", fmt: (prm) => fmt.moneyShort(prm.min_exposure) },
    { label: "Overrides", key: "overrides", fmt: (o) => Object.keys(o).length || "0" },
    { label: "Results", key: "id", num: false, fmt: (_, sc) => resultsFor(sc.id) },
    ...(canEdit ? [{ label: "", key: "id", fmt: (_, sc) => {
        const run = iconBtn("play_arrow", { title: `Run ${sc.name} on every zip` });
        run.addEventListener("click", () => runOne(sc, run));
        const ran = matrix.cells.some((c) => c.scenario_id === sc.id && c.status === "ok");
        return h("div", { class: "rowacts" },
          h("a", { class: "ib", href: `#/p/${pid}/scenario/${sc.id}`, "aria-label": `Edit ${sc.name}`,
                   title: `Edit ${sc.name}` }, icon("tune")),
          run,
          iconBtn("more_horiz", { title: `More for ${sc.name}`,
            onclick: (ev) => menu(ev.currentTarget, menuItems([
              ran ? { label: "All zips (Excel)", ico: "download",
                      href: `/api/projects/${pid}/export/results?scenario_id=${sc.id}`,
                      title: "One workbook: every zip's Results and LGD-to-Target tables, parameters and checks",
                      onclick: dl(`Building the all-zips workbook for ${sc.name}\u2026`) } : null,
              ran ? { label: "Workbooks (zip)", ico: "download",
                      href: `/api/projects/${pid}/export/results?scenario_id=${sc.id}&bundle=zip`,
                      title: "A zip holding each zip's values workbook",
                      onclick: dl(`Building a values workbook for every zip under ${sc.name}\u2026`) } : null,
              ran ? null : { label: "Run it to export", ico: "play_arrow", onclick: () => runOne(sc, run) },
              null,
              { label: "Copy scenario", ico: "save", onclick: () => clone(sc) },
              { label: "Delete scenario", ico: "delete", danger: true, onclick: () => delScenario(sc) },
            ].filter((x) => x !== undefined)), { align: "right", width: 210 }) }));
      } }] : []),
  ], scenarios, { plain: true,
    elide: { head: 6, tail: 0, label: (a, b, n) => `\u2026 ${n} more scenarios` },
  }) : h("p", { class: "empty" }, "No scenarios yet. A scenario is a named set of parameters that runs against every zip.");

  const outstanding = matrix.cells.filter((c) => c.status !== "ok" || c.stale || c.legacy).length;
  const total = matrix.datasets.length * matrix.scenarios.length;
  const fullScale = (biggestChange() * 10000).toFixed(biggestChange() * 10000 < 10 ? 1 : 0);
  const runAllBtn = btn(outstanding ? `Run ${outstanding} stale or not run` : "Run all scenarios",
                        { kind: "primary", ico: "play_arrow" });
  runAllBtn.addEventListener("click", () => runAll(runAllBtn));

  const assistant = (await assistantEnabled())
    ? assistantPanel({ pid, view: `the project page of ${project.name}`, canApply: canEdit, onApplied: refresh }) : null;

  return {
    after: drawCompare,
    trail: [{ label: "Projects", href: "#/projects" }, { label: project.name }],
    node: h("div", { class: "page" },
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
        note: `Cell: LGD (5dp) \u00b7 change vs original in bp \u00b7 bar = size of change (full = ${fullScale} bp)`,
        actions: matrix.datasets.length && matrix.scenarios.length ? [pivotSeg, leadSeg] : [],
        cls: "flat",
        body: h("div", null, filterHost, h("div", { class: "mxbody" }, matrixHost)),
      }),
      series.length ? card({ title: "Compare final LGD by TermStep", actions: [compareCtl],
                             body: compareHost }) : null,
      // zips and scenarios are two lists of the same project, read side by side until the
      // window is too narrow to hold both
      h("div", { class: "hubgrid" },
        card({ title: h("span", null, "Zips ", h("span", { class: "cnt" }, project.datasets.length)),
               note: project.datasets.length > 1 ? "Below 1100px: name frozen, detail columns scroll." : "",
               cls: "flat", body: h("div", null, h("div", { class: "scroll" }, zipTable),
                 canEdit ? h("div", { class: "card-b" }, drop, uploads) : null) }),
        card({ title: h("span", null, "Scenarios ", h("span", { class: "cnt" }, scenarios.length)),
               actions: canEdit ? [btn("New scenario", { ico: "add", onclick: newScenario })] : [],
               cls: "flat", body: h("div", { class: "scroll" }, scTable) })),
      assistant),
  };
}
