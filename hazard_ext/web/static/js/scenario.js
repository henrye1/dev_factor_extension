// Scenario editor: the parameters, and the zips that depart from them.

import { api } from "./api.js";
import { h, toast, reportError, openDialog, confirmDialog, field, dataTable, btn, iconBtn,
         icon, card } from "./ui.js";
import { FIELDS, fieldSet, formContext, paramForm, valueText } from "./params.js";

export async function scenarioView(pid, sid, ctx) {
  const [project, scenario, matrix] = await Promise.all([
    api.get(`/projects/${pid}`), api.get(`/projects/${pid}/scenarios/${sid}`), api.get(`/projects/${pid}/matrix`)]);
  const canEdit = project.role !== "viewer";
  const formCtx = formContext(project.datasets);
  if (!formCtx.eventTypes.length) formCtx.eventTypes = ["Lifetime", "LifetimeSingle", "TwelveMonthSingle"];
  const nZips = project.datasets.length;
  const results = matrix.cells.filter((c) => c.scenario_id === sid && c.status === "ok").length;

  const name = h("input", { type: "text", value: scenario.name, disabled: !canEdit });
  const desc = h("input", { type: "text", disabled: !canEdit, value: scenario.description });
  const form = paramForm(scenario.params, formCtx, { readOnly: !canEdit });

  const saveBtn = btn("Save changes", { ico: "save", onclick: () => save(false) });
  const runBtn = btn(`Save and run ${nZips} zip${nZips === 1 ? "" : "s"}`,
                     { kind: "primary", ico: "play_arrow", onclick: () => save(true) });
  // Results go stale only when the parameters actually change, so saving before any run is safe.
  const persist = (params) => api.put(`/projects/${pid}/scenarios/${sid}`, { name: name.value, description: desc.value, params });
  const save = async (thenRun) => {
    let params;
    try { params = form.values(); } catch (err) { return toast(err.message, true); }
    saveBtn.disabled = runBtn.disabled = true;
    const label = runBtn.textContent;
    if (thenRun) runBtn.textContent = "Saving and running…";
    try {
      await persist(params);
      if (thenRun) {
        const out = await api.post(`/projects/${pid}/scenarios/${sid}/run`, {});
        const bad = out.filter((o) => o.status === "error").length;
        toast(`Saved. ${out.length - bad} of ${out.length} zips run` + (bad ? `, ${bad} with errors` : ""), bad > 0);
      } else {
        toast("Scenario saved");
      }
      ctx.route();
    } catch (err) { reportError(err); saveBtn.disabled = runBtn.disabled = false; runBtn.textContent = label; }
  };

  // ---------------------------------------------------------------- overrides
  const overrideOf = (d) => scenario.overrides[String(d.id)] || {};
  const overridden = project.datasets.filter((d) => Object.keys(overrideOf(d)).length);

  const editOverride = (d) => {
    const of = paramForm(scenario.params, formCtx, { override: overrideOf(d) });
    openDialog({
      title: `Own values for ${d.name}`, wide: true,
      body: h("div", null,
        h("p", { class: "muted" }, "Tick a setting to give this zip its own value for it. " +
          "Everything unticked follows the scenario."),
        of.node),
      actions: [{ label: "Cancel" }, {
        label: "Save own values", kind: "primary",
        run: async () => {
          let params;
          try { params = of.values(); } catch (err) { toast(err.message, true); return true; }
          await api.put(`/projects/${pid}/scenarios/${sid}/overrides/${d.id}`, { params });
          toast(Object.keys(params).length ? "Saved" : "The zip follows the scenario again");
          ctx.route();
        },
      }],
    });
  };

  const clearOverride = (d) => confirmDialog(`${d.name} follows the scenario again?`,
    "Its own values for this scenario are removed. Its results go out of date until it is run again.",
    "Clear own values", async () => {
      await api.put(`/projects/${pid}/scenarios/${sid}/overrides/${d.id}`, { params: {} });
      toast("Cleared");
      ctx.route();
    });

  const addOverride = () => {
    const free = project.datasets.filter((d) => !Object.keys(overrideOf(d)).length);
    if (!free.length) return toast("Every zip already has its own values", true);
    const pick = h("select", null, free.map((d) => h("option", { value: d.id }, d.name)));
    openDialog({
      title: "Give a zip its own values",
      body: field("Zip", pick, "You choose which settings it departs on next."),
      actions: [{ label: "Cancel" }, { label: "Continue", kind: "primary",
        run: () => { const d = free.find((x) => String(x.id) === pick.value); setTimeout(() => editOverride(d), 0); } }],
    });
  };

  // One column per setting, so a row reads as the departure it is: a dot where the zip follows
  // the scenario, the zip's own figure where it does not.
  const overrideTable = overridden.length ? dataTable([
    { label: "Zip", key: "name", num: false, fz: true,
      fmt: (v, d) => h("a", { href: `#/p/${pid}/zip/${d.id}/${sid}` }, v) },
    ...FIELDS.map((f) => ({
      label: f.label === "Tail shape" ? "Shape" : f.label.replace(" (R)", ""), key: "id",
      cls: "", fmt: (_, d) => {
        const o = overrideOf(d);
        if (!fieldSet(f, o)) return h("span", { class: "mut" }, "·");
        return h("span", { class: "own" }, valueText(f, o[f.name]) || "blank");
      },
    })),
    ...(canEdit ? [{ label: "", key: "id", fmt: (_, d) => h("div", { class: "rowacts" },
        iconBtn("tune", { title: `Change what ${d.name} departs on`, onclick: () => editOverride(d) }),
        btn("Clear", { kind: "ghost", onclick: () => clearOverride(d) })) }] : []),
  ], overridden, { plain: true, cls: "overrides" }) : null;

  const followers = nZips - overridden.length;
  const overrideFoot = h("div", { class: "tfoot" },
    "Scenario value: ", h("span", { class: "mut" }, "·"), " Zip’s own value: tinted.",
    followers ? ` ${followers === nZips ? "All" : "Other"} ${followers} zip${followers === 1 ? "" : "s"} follow the scenario.` : "");

  return {
    trail: [{ label: "Projects", href: "#/projects" }, { label: project.name, href: `#/p/${pid}` },
            { label: "Scenario" }],
    node: h("div", { class: "page" },
      h("div", { class: "pagehead" },
        h("div", null,
          h("div", { class: "over" }, `Scenario · applies to all ${nZips} zip${nZips === 1 ? "" : "s"}`),
          h("h1", null, scenario.name)),
        canEdit ? h("div", { class: "actions" },
          btn("Cancel", { kind: "ghost", href: `#/p/${pid}` }), saveBtn, runBtn) : null),
      card({ body: h("div", { class: "namerow" }, field("Name", name), field("Description", desc)) }),
      form.node,
      // what saving costs, said before the save rather than after it
      results ? h("div", { class: "infoline" }, icon("info", { size: 18 }),
        h("div", null, `Changing any field marks this scenario’s ${results} result`,
          results === 1 ? "" : "s", " ", h("b", null, "out of date"),
          "; Excel export is refused until they are re-run.")) : null,
      card({
        title: h("span", null, "Per-zip overrides ", h("span", { class: "cnt" }, overridden.length)),
        note: "A zip with its own value ignores the scenario for that field only.",
        actions: canEdit ? [btn("Add override", { ico: "add", onclick: addOverride })] : [],
        cls: "flat",
        body: nZips
          ? h("div", null, overrideTable ? h("div", { class: "scroll" }, overrideTable) : null,
              h("div", { class: "card-b" }, overrideFoot))
          : h("div", { class: "card-b" },
              h("p", { class: "empty" }, "Upload zips on the project page to give them their own values here.")),
      })),
  };
}
