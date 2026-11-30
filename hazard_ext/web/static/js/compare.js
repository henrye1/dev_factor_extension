// Comparison of final LGD by TermStep across zips or across scenarios, and the filter chips
// that decide which of them the matrix and the chart show.

import { h, clear, menu, closeMenu, segmented } from "./ui.js";
import { lineChart, COLORS } from "./chart.js";

// Remembered filters and pivot per project, in this browser only.
export function loadView(pid) {
  try { return JSON.parse(localStorage.getItem(`view:${pid}`) || "{}"); } catch { return {}; }
}
export function saveView(pid, view) {
  try { localStorage.setItem(`view:${pid}`, JSON.stringify(view)); } catch { /* storage unavailable */ }
}

// Ten scenarios by seven zips is seventeen tick boxes, which is a row of chrome taller than
// the thing it filters. Each axis collapses to one chip saying what is shown; the boxes live
// in a panel under it, where they are only in the way while they are being used.
export function filterChips(datasets, scenarios, view, onChange) {
  const hidden = { d: new Set(view.hideDatasets || []), s: new Set(view.hideScenarios || []) };
  const chips = {};

  const emit = () => {
    onChange({ hideDatasets: [...hidden.d], hideScenarios: [...hidden.s] });
    paint();
  };
  const paint = () => {
    for (const [kind, word] of [["d", "zip"], ["s", "scenario"]]) {
      const all = kind === "d" ? datasets : scenarios;
      const shown = all.filter((x) => !hidden[kind].has(x.id)).length;
      clear(chips[kind]).append(shown === all.length
        ? `All ${all.length} ${word}${all.length === 1 ? "" : "s"}`
        : `${shown} of ${all.length} ${word}${all.length === 1 ? "" : "s"}`);
      chips[kind].classList.toggle("p-info", shown !== all.length);
      chips[kind].classList.toggle("p-draft", shown === all.length);
    }
  };

  const panel = (kind) => {
    const all = kind === "d" ? datasets : scenarios;
    const list = h("div", { class: "mlist" }, all.map((it) => {
      const box = h("input", { type: "checkbox", checked: !hidden[kind].has(it.id) });
      box.addEventListener("change", () => {
        box.checked ? hidden[kind].delete(it.id) : hidden[kind].add(it.id);
        emit();
      });
      return h("label", { class: "mi" }, box, it.name);
    }));
    const set = (on) => () => {
      all.forEach((x) => (on ? hidden[kind].delete(x.id) : hidden[kind].add(x.id)));
      [...list.querySelectorAll("input")].forEach((b) => { b.checked = on; });
      emit();
    };
    return h("div", null, list, h("div", { class: "mfoot" },
      h("button", { class: "link", type: "button", onclick: set(true) }, "All"),
      h("button", { class: "link", type: "button", onclick: set(false) }, "None")));
  };

  for (const kind of ["d", "s"]) {
    chips[kind] = h("button", {
      class: "pill chipbtn", type: "button", "aria-expanded": "false",
      title: kind === "d" ? "Choose which zips are shown" : "Choose which scenarios are shown",
      onclick: (ev) => menu(ev.currentTarget, panel(kind), { width: 260 }),
    });
  }
  paint();
  return [chips.d, chips.s];
}

export function applyFilters(view, datasets, scenarios) {
  const hd = new Set(view.hideDatasets || []), hs = new Set(view.hideScenarios || []);
  return { datasets: datasets.filter((d) => !hd.has(d.id)), scenarios: scenarios.filter((s) => !hs.has(s.id)) };
}

// A block with an axis switch: one scenario across zips, or one zip across scenarios.
// `series` is the /projects/{pid}/series response. The controls belong in the card's header,
// so they are returned separately from the chart they drive.
export function compareBlock({ pid, datasets, scenarios, series, view, onView }) {
  const chartHost = h("div");
  const state = { axis: view.axis || "scenario", scenarioId: view.scenarioId || (scenarios[0] && scenarios[0].id),
                  datasetId: view.datasetId || (datasets[0] && datasets[0].id) };
  void pid;
  const scenSel = h("select", { class: "inp", "aria-label": "Scenario" },
    scenarios.map((s) => h("option", { value: s.id, selected: s.id === state.scenarioId }, s.name)));
  const dsSel = h("select", { class: "inp", "aria-label": "Zip" },
    datasets.map((d) => h("option", { value: d.id, selected: d.id === state.datasetId }, d.name)));
  const axisSeg = segmented([["scenario", "One scenario, all zips"], ["dataset", "One zip, all scenarios"]],
    state.axis, (v) => { state.axis = v; draw(); }, "What the lines are");

  const draw = () => {
    const byScenario = state.axis === "scenario";
    scenSel.hidden = !byScenario; dsSel.hidden = byScenario;
    const fixedId = byScenario ? Number(scenSel.value) : Number(dsSel.value);
    const items = byScenario ? datasets : scenarios;
    const shown = items.slice(0, COLORS.scenario.length);
    const lines = [];
    shown.forEach((it, i) => {
      const s = series.find((x) => byScenario ? (x.scenario_id === fixedId && x.dataset_id === it.id)
                                              : (x.dataset_id === fixedId && x.scenario_id === it.id));
      if (!s) return;
      lines.push({ name: it.name + (s.stale ? " (out of date)" : ""), color: COLORS.scenario[i % COLORS.scenario.length],
                   pts: s.ts.map((t, k) => [t, s.lgd_final[k]]) });
    });
    const fixedName = byScenario ? (scenarios.find((s) => s.id === fixedId) || {}).name
                                 : (datasets.find((d) => d.id === fixedId) || {}).name;
    if (!lines.length) {
      clear(chartHost).classList.add("chart");
      chartHost.append(h("p", { class: "empty" },
        "No computed results for this selection. Run the scenario, or widen the filters."));
      return;
    }
    lineChart(chartHost, {
      title: byScenario ? `${fixedName}: final LGD by TermStep for each zip`
                        : `${fixedName}: final LGD by TermStep under each scenario`,
      chrome: false,
      legendSide: true,
      legendTitle: (byScenario ? "Zips" : "Scenarios") + " · click to hide",
      legendNote: items.length > shown.length
        ? `The first ${shown.length} of ${items.length} are shown; use Show above to choose.`
        : `Lines use a separate ramp of ${COLORS.scenario.length} — shape colours stay reserved for shapes.`,
      xLabel: "TermStep", series: lines,
    });
    onView && onView({ axis: state.axis, scenarioId: Number(scenSel.value), datasetId: Number(dsSel.value) });
  };
  scenSel.addEventListener("change", draw);
  dsSel.addEventListener("change", draw);
  return { node: chartHost, controls: [axisSeg, scenSel, dsSel], draw };
}

export { closeMenu };
