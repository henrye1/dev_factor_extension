// Small DOM helpers and the shared components. Everything is built with textContent /
// attributes, never innerHTML, so names coming from uploads and the API cannot inject markup.
// The app runs under default-src 'self', so there are no inline styles or scripts: anything
// positional is set through the CSSOM, which the policy allows.

import { icon } from "./icons.js";

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else if (k === "checked" || k === "disabled" || k === "selected" || k === "hidden") el[k] = Boolean(v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

// ------------------------------------------------------------------ formats
const nf0 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const blank = "–";
export const fmt = {
  lgd: (v) => (v === null || v === undefined ? blank : (Math.abs(v) < 5e-5 ? 0 : v).toFixed(4)),
  lgd3: (v) => (v === null || v === undefined ? blank : v.toFixed(3)),
  lgd5: (v) => (v === null || v === undefined ? blank : v.toFixed(5)),
  lgd7: (v) => (v === null || v === undefined ? blank : v.toFixed(7)),
  signed10: (v) => (v === null || v === undefined ? blank : (v < 0 ? "−" : "+") + Math.abs(v).toFixed(10)),
  signed: (v) => (v === null || v === undefined ? blank : Math.abs(v) < 5e-5 ? "0.0000" : (v > 0 ? "+" : "−") + Math.abs(v).toFixed(4)),
  int: (v) => (v === null || v === undefined ? blank : nf0.format(v)),
  money: (v) => (v === null || v === undefined ? blank : nf0.format(v)),
  moneyShort: (v) => {
    if (v === null || v === undefined) return blank;
    if (Math.abs(v) >= 1e9) return "R" + (v / 1e9).toFixed(2) + "bn";
    if (Math.abs(v) >= 1e6) return "R" + (v / 1e6).toFixed(1) + "m";
    return "R" + nf0.format(v);
  },
  pct: (v, d = 2) => (v === null || v === undefined ? blank : (v * 100).toFixed(d) + "%"),
  num: (v, d = 4) => (v === null || v === undefined ? blank : v.toFixed(d)),
  sci: (v) => (v === null || v === undefined ? blank : Math.abs(v) < 5e-10 ? "0.0000" : v.toExponential(1)),
  sci6: (v) => (v === null || v === undefined ? blank : Math.abs(v) < 5e-12 ? "0" : v.toExponential(4)),
  // Change against the original, in basis points. The decimals that matter are the first two
  // under 10 bp and the first one above it, because that is where the whole deliverable lives.
  bp: (v) => {
    if (v === null || v === undefined) return blank;
    const b = v * 10000;
    const d = Math.abs(b) < 10 ? 2 : 1;
    return (b > 0 ? "+" : b < 0 ? "\u2212" : "") + Math.abs(b).toFixed(d) + " bp";
  },
  // a created-on date: the minute it happened is noise in a list of projects
  day: (iso) => {
    if (!iso) return blank;
    return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  },
  date: (iso) => {
    if (!iso) return blank;
    const d = new Date(iso);
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) +
      " " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  },
};

// ------------------------------------------------------------------- checks
// One of the workbook's dashboard checks, as a coloured PASS / WARN / FAIL chip.
export function checkChip(status) {
  const cls = status === "PASS" ? "pass" : status === "WARN" ? "warn" : "fail";
  return h("span", { class: "chk " + cls }, status);
}

// The run-off structure test (StructOK) as the upload page shows it.
export function structureCell(profile) {
  if (!profile || profile.structure_ok === undefined) {
    return h("span", { class: "muted", title: "Drop the zip on the project again to test its structure" }, "Re-upload to test");
  }
  return profile.structure_ok
    ? h("span", { class: "muted", title: "Every vintage starts at bucket 0, runs month by month and never comes back from zero" }, "Usable")
    : h("span", { class: "tie-bad", title: profile.structure_problem }, profile.structure_problem);
}

// ------------------------------------------------------------- the LGD split
// Four LGDs that agree to three decimal places, and the fourth decimal is the answer. Showing
// the whole number at one weight hides the only part that differs, so the digits shared with
// the original are set back and the digits that differ carry the emphasis.
export function lgdSplit(value, against, digits = 7) {
  const mine = (value ?? 0).toFixed(digits);
  const theirs = (against ?? value ?? 0).toFixed(digits);
  let i = 0;
  while (i < mine.length && mine[i] === theirs[i]) i += 1;
  return h("span", { class: "big" },
    h("span", { class: "pre" }, mine.slice(0, i)),
    h("span", { class: "dif" }, mine.slice(i)));
}

// -------------------------------------------------------------- components
export function card({ title, actions = [], note = "", body = null, flush = false, cls = "" }) {
  const head = title || actions.length || note
    ? h("div", { class: "card-h" },
        title ? h("h2", null, title) : null,
        note ? h("span", { class: "note" }, note) : null,
        actions.length ? h("div", { class: "acts" }, actions) : null)
    : null;
  return h("section", { class: "card " + cls }, head,
           body === null ? null : h("div", { class: "card-b" + (flush ? " flush" : "") }, body));
}

/** A button or link styled as one. `kind`: primary | ghost | danger. `ico`: an icon name. */
export function btn(label, { kind = "", ico = "", href = "", onclick = null, title = "",
                             disabled = false, type = "button" } = {}) {
  const attrs = { class: ["btn", kind].filter(Boolean).join(" "), title: title || null };
  const kids = [ico ? icon(ico) : null, label];
  if (href) return h("a", { ...attrs, href, onclick: onclick || null }, kids);
  return h("button", { ...attrs, type, disabled, onclick: onclick || null }, kids);
}

/** A small icon-only button, for row actions and steppers. */
export function iconBtn(name, { onclick = null, title = "", disabled = false } = {}) {
  return h("button", { class: "ib", type: "button", title, "aria-label": title, disabled,
                       onclick: onclick || null }, icon(name));
}

export function pill(text, kind = "") {
  return h("span", { class: "pill " + (kind ? "p-" + kind : "") }, text);
}

/** The status of a whole result: READY or ATTENTION, never red, always spelled out. */
export function statusPill(status) {
  const ok = status === "READY";
  return h("span", { class: "pill " + (ok ? "p-ready" : "p-att") },
           icon(ok ? "check_circle" : "error", { size: 14 }), status);
}

// A panel hung off a button: the matrix filters, a row's less-used actions. One is open at a
// time, it closes on Escape, on an outside click and on choosing something, and focus returns
// to the button that opened it — a dialog would be too heavy for a filter.
let openMenu = null;
export function closeMenu() {
  if (!openMenu) return;
  const { panel, anchor } = openMenu;
  openMenu = null;
  panel.remove();
  anchor.setAttribute("aria-expanded", "false");
  document.removeEventListener("keydown", menuKeys, true);
  document.removeEventListener("mousedown", menuAway, true);
}
function menuKeys(ev) { if (ev.key === "Escape") { const a = openMenu && openMenu.anchor; closeMenu(); a && a.focus(); } }
function menuAway(ev) {
  if (!openMenu) return;
  if (!openMenu.panel.contains(ev.target) && !openMenu.anchor.contains(ev.target)) closeMenu();
}

/** Open `body` under `anchor`. Returns the panel. */
export function menu(anchor, body, { align = "left", width = null } = {}) {
  const was = openMenu && openMenu.anchor === anchor;
  closeMenu();
  if (was) return null;                       // a second click on the same button closes it
  const panel = h("div", { class: "menu", role: "group" }, body);
  if (width) panel.style.width = width + "px";
  document.body.append(panel);
  const r = anchor.getBoundingClientRect();
  const top = r.bottom + window.scrollY + 4;
  panel.style.top = top + "px";
  const w = panel.offsetWidth;
  const left = align === "right" ? r.right + window.scrollX - w : r.left + window.scrollX;
  panel.style.left = Math.max(8, Math.min(left, window.innerWidth - w - 8)) + "px";
  anchor.setAttribute("aria-expanded", "true");
  openMenu = { panel, anchor };
  document.addEventListener("keydown", menuKeys, true);
  document.addEventListener("mousedown", menuAway, true);
  panel.querySelector("button, a, input")?.focus();
  return panel;
}

/** The rows of a menu: [{label, ico, onclick, href, danger}] — `null` draws a rule. */
export function menuItems(items) {
  return items.map((it) => {
    if (!it) return h("hr");
    const kids = [it.ico ? icon(it.ico, { size: 16 }) : null, it.label];
    const act = (ev) => { closeMenu(); it.onclick && it.onclick(ev); };
    return it.href
      ? h("a", { class: "mi" + (it.danger ? " danger" : ""), href: it.href, title: it.title || null, onclick: act }, kids)
      : h("button", { class: "mi" + (it.danger ? " danger" : ""), type: "button", title: it.title || null, onclick: act }, kids);
  });
}

export function notice(kind, ...children) {
  const ico = kind === "error" ? "error" : kind === "info" ? "info" : "history";
  return h("div", { class: "notice " + (kind === "warn" ? "" : kind) },
           icon(ico, { size: 20 }), h("div", { class: "grow" }, children));
}

/** A label/value grid. Items are [label, value] or [label, value, {own, help}]. */
export function kvGrid(items) {
  return h("dl", { class: "kv" }, items.filter(Boolean).map(([k, v, o = {}]) =>
    h("div", null,
      h("dt", null, k, o.help || null),
      h("dd", { class: o.own ? "own" : "" }, v))));
}

/** A segmented control. options: [[value, label], ...]. Returns the element; read `.value`. */
export function segmented(options, value, onchange, label = "") {
  const wrap = h("div", { class: "seg", role: "group", "aria-label": label });
  const paint = () => [...wrap.children].forEach((b, i) =>
    b.setAttribute("aria-pressed", String(String(options[i][0]) === String(wrap.value))));
  wrap.value = value;
  for (const [v, l] of options) {
    wrap.append(h("button", { type: "button", onclick: () => {
      wrap.value = v; paint(); if (onchange) onchange(v);
    } }, l));
  }
  paint();
  wrap.setValue = (v) => { wrap.value = v; paint(); };
  return wrap;
}

export { icon };

// -------------------------------------------------------------------- toast
export function toast(message, bad = false) {
  const box = document.getElementById("toast");
  const item = h("div", { class: bad ? "bad" : "", role: bad ? "alert" : "status" }, message);
  box.append(item);
  setTimeout(() => item.remove(), bad ? 9000 : 4000);
}

export function reportError(err) {
  if (err && err.status === 401) return;         // the router shows the sign-in page
  toast(err && err.message ? err.message : String(err), true);
}

// ------------------------------------------------------------------ dialogs
export function openDialog({ title, over = "", body, actions = [], foot: footOf = null,
                             wide = false, cls = "" }) {
  const dlg = h("dialog", { class: [wide ? "wide" : "", cls].filter(Boolean).join(" ") });
  const foot = h("div", { class: "foot" });
  const close = () => { dlg.close(); dlg.remove(); };
  for (const a of actions) {
    const btn = h("button", { class: "btn " + (a.kind || ""), type: "button" }, a.label);
    btn.addEventListener("click", async () => {
      if (!a.run) return close();
      btn.disabled = true;
      try {
        const keepOpen = await a.run();
        if (keepOpen !== true) close();
      } catch (err) {
        reportError(err);
      } finally {
        btn.disabled = false;
      }
    });
    foot.append(btn);
  }
  dlg.append(
    h("div", { class: "card-h" },
      h("div", null, over ? h("div", { class: "over" }, over) : null, h("h2", null, title)),
      h("button", { class: "ib x", type: "button", "aria-label": "Close", onclick: close }, icon("close"))),
    h("div", { class: "card-b" }, body),
    // a caller that needs more than a row of buttons builds the whole foot itself
    footOf ? footOf({ close }) : foot);
  dlg.addEventListener("cancel", () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return { close, dlg };
}

export function confirmDialog(title, text, label, run, danger = true) {
  return openDialog({
    title, body: h("p", null, text),
    actions: [{ label: "Cancel" }, { label, kind: danger ? "danger" : "primary", run }],
  });
}

export function field(label, control, hint) {
  const id = "f" + Math.random().toString(36).slice(2, 9);
  control.id = id;
  return h("div", { class: "field" }, h("label", { for: id }, label), control, hint ? h("div", { class: "hint" }, hint) : null);
}

// --------------------------------------------------------------------- tabs
export function tabs(items) {
  // items: [{label, render: () => Node}]
  const bar = h("div", { class: "tabs", role: "tablist" });
  const pane = h("div", { role: "tabpanel" });
  const select = (i) => {
    [...bar.children].forEach((b, j) => b.setAttribute("aria-selected", String(i === j)));
    clear(pane).append(items[i].render());
  };
  items.forEach((it, i) => bar.append(h("button", { type: "button", role: "tab", onclick: () => select(i) }, it.label)));
  select(0);
  return h("div", null, bar, pane);
}

// -------------------------------------------------------------------- table
export function dataTable(columns, rows, opts = {}) {
  // columns: [{label, key, fmt, num, cls, fz, g}] ; rows: array of objects
  //   fz  this column stays put while the rest scrolls sideways
  //   g   a rule to its left, marking the start of a column group
  // opts.groups  [{label, span}] laid over the headings, so the three shape triplets read as
  //              triplets instead of as nine unrelated columns
  // opts.elide   {head, tail} keeps the first and last rows and replaces the middle with one
  //              line saying how many were dropped: a 300-row table is unreadable anyway
  const thead = h("thead");
  if (opts.groups) {
    thead.append(h("tr", null, opts.groups.map((g) =>
      h("th", { class: "colgrp" + (g.label ? "" : " blank"), colspan: g.span }, g.label || ""))));
  }
  thead.append(h("tr", null, columns.map((c) =>
    h("th", { class: [c.num === false ? "l" : "num", c.fz ? "fz" : "", c.g ? "g" : ""].filter(Boolean).join(" ") },
      c.label))));

  const shown = [];
  const el = opts.elide;
  if (el && rows.length > el.head + el.tail + 2) {
    shown.push(...rows.slice(0, el.head).map((r) => ({ r })));
    shown.push({ gap: rows.length - el.head - el.tail, from: el.head + 1, to: rows.length - el.tail });
    shown.push(...rows.slice(rows.length - el.tail).map((r) => ({ r })));
  } else {
    shown.push(...rows.map((r) => ({ r })));
  }

  const tbody = h("tbody");
  for (const item of shown) {
    if (item.gap) {
      const label = opts.elide.label || ((a, b, n) => `Rows ${a}\u2013${b} \u00b7 ${n} rows`);
      tbody.append(h("tr", { class: "gap" },
        h("td", { colspan: columns.length }, label(item.from, item.to, item.gap))));
      continue;
    }
    const r = item.r;
    const tr = h("tr", { class: opts.rowClass ? opts.rowClass(r) : "" });
    for (const c of columns) {
      const raw = r[c.key];
      const text = c.fmt ? c.fmt(raw, r) : raw === null || raw === undefined ? blank : raw;
      tr.append(h("td", { class: [c.num === false ? "l" : "num", c.fz ? "fz" : "", c.g ? "g" : "",
                                  c.cls || ""].filter(Boolean).join(" ") }, text));
    }
    tbody.append(tr);
    // a row that has something wrong with it says so on its own line, where there is room for
    // the sentence, rather than in a cell that would have to be hovered to be read
    const note = opts.rowNote && opts.rowNote(r);
    if (note) tbody.append(h("tr", { class: "rownote" }, h("td", { colspan: columns.length }, note)));
  }
  return h("div", { class: "tablewrap" + (opts.plain ? " plain" : "") },
           h("table", { class: opts.cls || "" }, thead, tbody));
}

export function columnsToRows(table) {
  // {a: [..], b: [..]} -> [{a, b}, ...]
  const keys = Object.keys(table);
  const n = table[keys[0]].length;
  const rows = new Array(n);
  for (let i = 0; i < n; i++) {
    const r = {};
    for (const k of keys) r[k] = table[k][i];
    rows[i] = r;
  }
  return rows;
}

// --------------------------------------------------------------------- busy
// One indicator for the whole app. `beginBusy` returns a function that ends that piece of
// work; the indicator stays while any piece is running. Blocking work (anything that changes
// data, a download, a page load) covers the page and swallows clicks straight away, and shows
// its panel after a short delay so a quick save does not flash. Reads only show the top bar.
const busyState = { count: 0, blocking: 0, labels: [], timer: null };

function paintBusy() {
  const el = document.getElementById("busy");
  if (!el) return;
  const on = busyState.count > 0;
  el.classList.toggle("on", on);
  const label = busyState.labels[busyState.labels.length - 1] || "Working…";
  el.querySelector(".t").textContent = label;
  if (!on) {
    el.classList.remove("block");
    clearTimeout(busyState.timer);
    busyState.timer = null;
  } else if (busyState.blocking > 0 && !busyState.timer && !el.classList.contains("block")) {
    busyState.timer = setTimeout(() => {
      busyState.timer = null;
      if (busyState.blocking > 0) el.classList.add("block");
    }, 250);
  }
}

export function beginBusy({ block = true, label = "" } = {}) {
  busyState.count += 1;
  if (block) {
    busyState.blocking += 1;
    if (label) busyState.labels.push(label);
  }
  paintBusy();
  let done = false;
  return () => {
    if (done) return;
    done = true;
    busyState.count -= 1;
    if (block) {
      busyState.blocking -= 1;
      if (label) busyState.labels.splice(busyState.labels.lastIndexOf(label), 1);
    }
    paintBusy();
  };
}

// Runs `fn` under the blocking indicator and returns its result.
export async function withBusy(label, fn) {
  const end = beginBusy({ block: true, label });
  try { return await fn(); } finally { end(); }
}
