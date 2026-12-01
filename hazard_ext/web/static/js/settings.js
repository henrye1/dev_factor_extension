// Project settings: the client's applied curves, the comparison against our fitted tails,
// the members, and the project itself.

import { api } from "./api.js";
import { h, clear, toast, reportError, confirmDialog, openDialog, field, fmt, dataTable,
         btn, iconBtn, segmented, card } from "./ui.js";
import { lineChart, COLORS } from "./chart.js";

const APPLIED = "#4a3aa7";
const ROLE_CAN = {
  owner: "Upload, run, edit, manage members",
  editor: "Upload, run, edit",
  viewer: "Read and export",
};

export async function settingsView(pid, ctx) {
  const [project, members] = await Promise.all([api.get(`/projects/${pid}`), api.get(`/projects/${pid}/members`)]);
  const isOwner = project.role === "owner";
  const canEdit = project.role !== "viewer";
  const refresh = ctx.route;
  const me = await api.get("/auth/me").catch(() => null);

  // ----------------------------------------------- the client's applied curves
  const applied = project.curves.filter((c) => c.kind === "applied");
  // a curve is matched to a zip by the zip's category, so the row names the zips it is drawn on
  const zipsFor = (label) => project.datasets.filter((d) => d.category === label).map((d) => d.name);
  const withoutCurve = project.datasets.filter((d) => !applied.some((c) => c.label === d.category)).length;

  const uploadApplied = () => {
    const file = h("input", { type: "file", accept: ".csv,.xlsx" });
    const basis = h("select", null,
      h("option", { value: "face" }, "Share of the balance at default (face value)"),
      h("option", { value: "outstanding" }, "Share of the balance still outstanding each month"));
    openDialog({
      title: "Upload client applied curves",
      body: h("div", null,
        field("File", file, "A .csv or .xlsx: first column t = 1, 2, 3 and so on, then one column per " +
          "zip category (11, 15, 22, 23, 25, 44, ALL). A category already uploaded is replaced."),
        field("The monthly rates are a", basis, "Face value: each month’s cash as a share of the balance at " +
          "default. Outstanding: a share of what is still owed at the start of that month.")),
      actions: [{ label: "Cancel" }, { label: "Upload", kind: "primary", run: async () => {
        if (!file.files.length) { toast("Choose a .csv or .xlsx file first", true); return true; }
        const form = new FormData();
        form.append("file", file.files[0]);
        form.append("kind", "applied");
        form.append("basis", basis.value);
        await api.upload(`/projects/${pid}/curves`, form);
        toast("Applied curves uploaded");
        refresh();
      } }],
    });
  };
  const removeApplied = (c) => confirmDialog(`Remove the applied curve ${c.label}?`,
    "It disappears from the comparison charts. Results are not affected.",
    "Remove curve", async () => { await api.del(`/projects/${pid}/curves/${c.id}`); toast("Curve removed"); refresh(); });

  const curveTable = applied.length ? dataTable([
    { label: "Zip", key: "label", num: false, fz: true, fmt: (label) => {
        const zips = zipsFor(label);
        const ln = h("span", { class: "ln" });
        ln.style.borderColor = APPLIED;
        return h("span", { class: "who" }, ln,
          zips.length ? zips.join(", ") : h("span", { class: "mut" }, `${label} · no zip in this category`));
      } },
    { label: "File", key: "source_filename", num: false,
      fmt: (v) => v || h("span", { class: "mut" }, "—") },
    { label: "Months", key: "length" },
    { label: "Uploaded as", key: "basis", num: false,
      fmt: (v) => (v === "outstanding" ? "Outstanding balance" : "Face value") },
    { label: "Recovery on face", key: "total", fmt: (v) => (v * 100).toFixed(1) + "%" },
    { label: "Uploaded", key: "uploaded_at", num: false, fmt: (v, c) =>
        (v ? `${fmt.day(v)} · ${c.uploaded_by_name || "—"}` : h("span", { class: "mut" }, "—")) },
    ...(canEdit ? [{ label: "", key: "id", fmt: (_, c) =>
        iconBtn("delete", { title: `Remove the curve for ${c.label}`, onclick: () => removeApplied(c) }) }] : []),
  ], applied, { plain: true,
    rowNote: () => null,
  }) : null;

  const curvesCard = card({
    title: "Client applied curves",
    note: "The curve the business currently books, for comparison only.",
    actions: [
      canEdit ? btn("Upload curves", { ico: "upload", onclick: uploadApplied }) : null,
      applied.length && project.scenarios.length
        ? btn("All curves", { ico: "download", title: "Every zip’s curves next to the client’s, for the first scenario",
            onclick: () => api.download(`/api/projects/${pid}/export/curves?scenario_id=${project.scenarios[0].id}`,
              "Building the curves workbook for every zip…").catch(reportError) })
        : null,
    ].filter(Boolean),
    cls: "flat",
    body: h("div", null,
      curveTable ? h("div", { class: "scroll" }, curveTable) : null,
      h("div", { class: "card-b" }, h("div", { class: "tfoot" }, applied.length
        ? (withoutCurve
            ? `${withoutCurve} zip${withoutCurve === 1 ? "" : "s"} ${withoutCurve === 1 ? "has" : "have"} no client curve.`
            : "Every zip is matched to a curve.")
        : "No applied curves yet. They are drawn on the charts as a dashed comparison and never change a result."))),
  });

  // ------------------------------------------ our fitted tails against theirs
  const chartHost = h("div");
  const tablesHost = h("div", { class: "twoup" });
  const zipSel = h("select", null, project.datasets.map((d) => h("option", { value: d.id }, d.name + (d.category ? ` (${d.category})` : ""))));
  const scnSel = h("select", null, project.scenarios.map((s) => h("option", { value: s.id }, s.name)));
  const tsInput = h("input", { type: "number", min: 1, value: 1, "aria-label": "TermStep" });
  let shownAs = "monthly";
  const shownSeg = segmented([["monthly", "Monthly"], ["cumulative", "Cumulative"]], shownAs,
    (v) => { shownAs = v; draw(); }, "What the chart plots");
  let token = 0;

  const running = (ys) => {
    let sum = 0;
    return ys.map((y) => { if (y !== null && y !== undefined) sum += y; return sum; });
  };

  async function draw() {
    if (!project.datasets.length || !project.scenarios.length) return;
    const mine = ++token;
    const did = Number(zipSel.value), sid = Number(scnSel.value);
    const ts = Math.max(1, Math.round(Number(tsInput.value) || 1));
    tsInput.value = ts;
    try {
      const c = await api.get(`/projects/${pid}/results/${sid}/${did}/compare_curves?ts=${ts}&basis=face`);
      if (mine !== token) return;
      const cum = shownAs === "cumulative";
      const S = c.series;
      // A log plot that runs to MaxBucket is mostly empty: the fitted tail is under a millionth
      // of a percent long before then. Stop where the selected shape does, as the result page does.
      const sel = S[c.selected] || [];
      let last = sel.length - 1;
      while (last > 0 && !(sel[last] > 1e-9)) last -= 1;
      const keep = cum ? sel.length
        : Math.min(sel.length, Math.max(last + 2, (c.last_cred - c.ts + 1) * 3));
      const cut = (a) => a.slice(0, keep);
      const pts = (ys) => { const v = cut(cum ? running(ys) : ys); return cut(c.bucket).map((b, i) => [b, v[i]]); };
      const mark = (k, label) => label + (k === c.selected ? " (selected)" : "");
      const wide = (k) => (k === c.selected ? 3 : 1.6);
      lineChart(chartHost, {
        title: `TermStep ${ts}: the client’s applied curve against our fitted tails`,
        chrome: false,
        xLabel: "Bucket (month after default)",
        yLog: !cum,
        refs: [{ x: c.last_cred, label: `Last credible ${c.last_cred}` }],
        series: [
          { name: "Observed", color: "#020205", width: 1.4, pts: pts(S.observed) },
          { name: mark("exp", "Exponential"), color: COLORS.exp, width: wide("exp"), pts: pts(S.exp) },
          { name: mark("logn", "Log-normal"), color: COLORS.logn, width: wide("logn"), pts: pts(S.logn) },
          { name: mark("ll", "Log-logistic"), color: COLORS.ll, width: wide("ll"), pts: pts(S.ll) },
          ...(S.applied ? [{ name: `Client applied (${c.applied_label})`, color: APPLIED, dash: true, width: 2.5, pts: pts(S.applied) }] : []),
        ],
      });

      const obsCum = running(S.observed);
      const monthCum = (m) => {
        const i = c.bucket.indexOf(m);
        return i < 0 || m > c.last_cred ? null : obsCum[i];
      };
      clear(tablesHost).append(
        h("div", null, h("div", { class: "over" }, "Fitted parameters"),
          dataTable([
            { label: "Shape", key: "label", num: false, fmt: (v, r) => {
                const sw = h("span", { class: "sw" });
                sw.style.background = COLORS[r.shape] || COLORS.file;
                return h("span", { class: "who" }, sw, v);
              } },
            { label: "Parameters", key: "params", num: false,
              fmt: (ps) => ps.map((p) => `${p.name} ${p.value.toFixed(4)}`).join(" · ") },
            { label: "WSSE", key: "wsse", fmt: (v) => (v === null ? "–" : v.toExponential(1)) },
          ], c.curve_params, { plain: true, rowClass: (r) => (r.selected ? "sel" : "") })),
        h("div", null, h("div", { class: "over" }, "Cumulative recovery to month"),
          dataTable([
            { label: "Month", key: "months" },
            { label: "Observed", key: "months", fmt: (m) => {
                const v = monthCum(m);
                return v === null ? h("span", { class: "mut" }, "—") : v.toFixed(4);
              } },
            { label: c.shape_label, key: "ours", fmt: (v) => (v === null ? "–" : v.toFixed(4)) },
            { label: "Client", key: "client", fmt: (v) =>
                (v === null || v === undefined ? h("span", { class: "mut" }, "—") : v.toFixed(4)) },
          ], c.cumulative, { plain: true })));
    } catch (err) {
      if (err.status === 404) {
        clear(chartHost).classList.add("chart");
        chartHost.append(h("p", { class: "empty" },
          "This scenario has not been run for this zip yet. Run it from the project page first."));
        clear(tablesHost);
      } else reportError(err);
    }
  }
  for (const el of [zipSel, scnSel]) el.addEventListener("change", draw);
  tsInput.addEventListener("change", draw);

  const comparison = project.datasets.length && project.scenarios.length ? card({
    title: "Curve comparison",
    actions: [btn("Comparison (Excel)", { ico: "download", href: "#",
      onclick: (ev) => {
        ev.preventDefault();
        api.download(`/api/projects/${pid}/export/curves?scenario_id=${scnSel.value}`,
          "Building the curves workbook for every zip. This takes up to half a minute…").catch(reportError);
      } })],
    body: h("div", { class: "cmpbody" },
      h("div", { class: "cmpctl" },
        field("Cohort (zip)", zipSel), field("Scenario", scnSel), field("TermStep", tsInput),
        h("div", { class: "field" }, h("label", null, "Basis"), shownSeg)),
      chartHost, tablesHost),
  }) : null;

  // ------------------------------------------------------------------ members
  const addMember = () => {
    const email = h("input", { type: "email", placeholder: "colleague@example.com" });
    const role = h("select", null, ["viewer", "editor", "owner"].map((r) =>
      h("option", { value: r }, r[0].toUpperCase() + r.slice(1) + ": " + ROLE_CAN[r].toLowerCase())));
    openDialog({
      title: "Add a member",
      body: h("div", null,
        field("Email", email, "The account must already exist. An administrator creates accounts."),
        field("Role", role)),
      actions: [{ label: "Cancel" }, { label: "Add member", kind: "primary", run: async () => {
        await api.put(`/projects/${pid}/members`, { email: email.value, role: role.value });
        toast("Member added");
        refresh();
      } }],
    });
  };
  const setRole = async (m, value) => {
    try { await api.put(`/projects/${pid}/members`, { email: m.email, role: value }); toast("Role changed"); refresh(); }
    catch (err) { reportError(err); refresh(); }
  };
  const removeMember = (m) => confirmDialog(`Remove ${m.name || m.email}?`, "They lose access to this project.",
    "Remove member", async () => { await api.del(`/projects/${pid}/members/${m.user_id}`); toast("Member removed"); refresh(); });

  const memberTable = dataTable([
    { label: "Name", key: "name", num: false, fz: true, fmt: (v, m) => h("span", { class: "who" },
        v || m.email, me && m.user_id === me.id ? h("span", { class: "mut" }, "(you)") : null) },
    { label: "Email", key: "email", num: false },
    { label: "Role", key: "role", num: false, fmt: (v, m) => {
        if (!isOwner) return v[0].toUpperCase() + v.slice(1);
        const sel = h("select", { class: "rolesel", "aria-label": `Role of ${m.email}` },
          ["viewer", "editor", "owner"].map((r) => h("option", { value: r, selected: r === v }, r[0].toUpperCase() + r.slice(1))));
        sel.addEventListener("change", () => setRole(m, sel.value));
        return sel;
      } },
    { label: "Can", key: "role", num: false, fmt: (v) => h("span", { class: "mut" }, ROLE_CAN[v] || "") },
    ...(isOwner ? [{ label: "", key: "user_id", fmt: (_, m) =>
        (me && m.user_id === me.id ? null
          : iconBtn("person_remove", { title: `Remove ${m.name || m.email}`, onclick: () => removeMember(m) })) }] : []),
  ], members, { plain: true });

  // ------------------------------------------------------------------ project
  const name = h("input", { type: "text", value: project.name, disabled: !isOwner });
  const rename = async () => {
    try { await api.patch(`/projects/${pid}`, { name: name.value, description: project.description }); toast("Renamed"); refresh(); }
    catch (err) { reportError(err); }
  };
  const removeProject = () => confirmDialog(`Delete ${project.name}?`,
    "Every zip, scenario, curve and result in the project is deleted. This cannot be undone.",
    "Delete project", async () => { await api.del(`/projects/${pid}`); toast("Project deleted"); location.hash = "#/projects"; });

  const counts = `Removes ${project.datasets.length} zip${project.datasets.length === 1 ? "" : "s"}, ` +
    `${project.scenarios.length} scenario${project.scenarios.length === 1 ? "" : "s"} and their results for every member. ` +
    "Cannot be undone.";
  const projectCard = isOwner ? card({
    title: "Project",
    body: h("div", { class: "projbody" },
      h("div", { class: "renamerow" }, field("Name", name), btn("Rename", { onclick: rename })),
      h("div", { class: "dangerrow" },
        h("div", { class: "grow" }, h("b", null, "Delete project"), h("div", { class: "lbl" }, counts)),
        btn("Delete project", { kind: "danger", ico: "delete", onclick: removeProject }))),
  }) : null;

  // the index down the side: four sections is enough to lose your place in
  const SECTIONS = [["curves", "Client applied curves"], ["compare", "Curve comparison"],
                    ["members", "Members"], ["project", "Project"]];
  const nav = h("nav", { class: "sectnav", "aria-label": "Sections" },
    SECTIONS.filter(([id]) => id !== "project" || isOwner)
      .filter(([id]) => id !== "compare" || comparison)
      .map(([id, label], i) => h("a", { class: i === 0 ? "on" : "", href: `#/p/${pid}/settings#${id}`,
        onclick: (ev) => {
          ev.preventDefault();
          const el = document.getElementById(id);
          if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
          nav.querySelectorAll("a").forEach((a) => a.classList.remove("on"));
          ev.currentTarget.classList.add("on");
        } }, label)));

  const section = (id, node) => { if (node) node.id = id; return node; };

  return {
    trail: [{ label: "Projects", href: "#/projects" }, { label: project.name, href: `#/p/${pid}` },
            { label: "Members and curves" }],
    after: draw,
    node: h("div", { class: "page" },
      h("div", { class: "pagehead" },
        h("div", null, h("div", { class: "over" }, `Project settings · ${project.role}`),
          h("h1", null, "Members and curves"))),
      h("div", { class: "sidepage" },
        nav,
        h("div", { class: "sidemain" },
          section("curves", curvesCard),
          section("compare", comparison),
          section("members", card({
            title: h("span", null, "Members ", h("span", { class: "cnt" }, members.length)),
            actions: isOwner ? [btn("Add member", { ico: "person_add", onclick: addMember })] : [],
            cls: "flat", body: memberTable })),
          section("project", projectCard)))),
  };
}
