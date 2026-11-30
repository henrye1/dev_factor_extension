// The scenario parameter form. Used in full for a scenario and, with a tick box per field,
// for a zip's override.

import { h } from "./ui.js";
import { helpButton } from "./help.js";

export const SHAPES = { exp: "Exponential", logn: "Log-normal", ll: "Log-logistic" };

// kind: int | float | select | text | month | vintage ; blank: the field may be left empty
// A "vintage" field is one control that writes vintage_years (empty for all vintages).
export const FIELDS = [
  { group: "Data", name: "rate", label: "Discount rate p.a.", kind: "float", blank: true,
    hint: "As a fraction, for example 0.1771. Leave empty for the InterestRate in the zip's debug.json." },
  { group: "Data", name: "vintages", label: "Vintages", kind: "vintage", blank: true,
    params: ["vintage_years"],
    hint: "Which default vintages feed the triangle: all of them, or the last N years before the report date." },
  { group: "Data", name: "report_date", label: "Report date (YYYY-MM)", kind: "month", blank: true,
    hint: "The month 'last N years' counts back from. Leave empty for the last month in each zip's run-off data." },
  { group: "Data", name: "event_type", label: "EventType", kind: "select", blank: true,
    options: (ctx) => [["", "The first in the data"], ...ctx.eventTypes.map((e) => [e, e])],
    hint: "Which block of the run-off triangle is used. The workbook always uses the first one." },

  { group: "Tail", name: "min_exposure", label: "Credibility cut, MinExposure (R)", kind: "float",
    hint: "A bucket is credible while its exposure is at least this, in Rand. Buckets below it are replaced by the fitted tail." },
  { group: "Tail", name: "window", label: "Anchor window W (months)", kind: "int",
    hint: "The last W credible buckets set the level of the tail." },
  { group: "Tail", name: "fit_start", label: "Fit starts at month", kind: "int",
    hint: "First month of TermStep 1 used to fit the shapes. Skips the early hump." },
  { group: "Tail", name: "shape", label: "Tail shape", kind: "select",
    options: () => Object.entries(SHAPES),
    hint: "The shape used for the selected LGD. All three are always fitted and reported." },

  { group: "Horizon", name: "max_bucket", label: "MaxBucket", kind: "int",
    hint: "Extension horizon: recoveries are counted to this month since default." },
  { group: "Horizon", name: "target_ts", label: "Target TermStep", kind: "int",
    hint: "The LGD table runs from TermStep 1 to this. It cannot be beyond MaxBucket." },
];

const LABELS = { vintage_years: "Vintages, last N years" };

// what each group of settings is deciding, in the words the help uses
const GROUP_NOTE = {
  Data: "Which rows and months feed the model",
  Tail: "How the curve is fitted and anchored",
  Horizon: "How far the tail is extended",
};

// "Vintages: last 10 years" / "Vintages: all"
export function vintageText(params) {
  if (params.vintage_years !== null && params.vintage_years !== undefined) return `last ${params.vintage_years} years`;
  return "all";
}

export function describe(name, value) {
  const f = FIELDS.find((x) => x.name === name);
  const label = f ? f.label : LABELS[name] || name;
  let text = value === null || value === "" ? "empty" : String(value);
  if (typeof value === "number" && Math.abs(value) >= 1000) text = value.toLocaleString("en-US");
  if (name === "shape") text = SHAPES[value] || text;
  return `${label}: ${text}`;
}

// The text for one form field given a full parameter object (handles the compound vintage field).
export function fieldText(f, params) {
  if (f.kind === "vintage") return `${f.label}: ${vintageText(params)}`;
  return describe(f.name, params[f.name]);
}

// Whether a parameter object (an override) sets a field.
export function fieldSet(f, params) {
  const keys = f.params || [f.name];
  return keys.some((k) => Object.prototype.hasOwnProperty.call(params, k));
}

function setDisabled(el, flag) {
  el.disabled = flag;
  for (const c of el.querySelectorAll ? el.querySelectorAll("select,input") : []) c.disabled = flag;
}

function vintageControl(value) {
  const mode = h("select", null,
    h("option", { value: "all" }, "All vintages"),
    h("option", { value: "years" }, "Last N years before the report date"));
  const years = h("input", { type: "number", step: "1", min: "1", max: "50", placeholder: "years", "aria-label": "Number of years" });
  const show = () => { years.hidden = mode.value !== "years"; };
  mode.addEventListener("change", show);
  const wrap = h("div", { class: "vintage" }, mode, years);
  wrap.set = (p) => {
    if (p.vintage_years !== null && p.vintage_years !== undefined) { mode.value = "years"; years.value = String(p.vintage_years); }
    else { mode.value = "all"; years.value = ""; }
    show();
  };
  wrap.read = () => {
    if (mode.value === "years") {
      const n = Number(years.value);
      if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error("Vintages: the number of years must be a whole number from 1 to 50");
      return { vintage_years: n };
    }
    return { vintage_years: null };
  };
  wrap.set(value || {});
  return wrap;
}

function control(f, value, ctx) {
  if (f.kind === "vintage") return vintageControl(value);
  if (f.kind === "month") {
    return h("input", { type: "month", value: value === null || value === undefined ? "" : String(value),
                        placeholder: f.blank ? "empty" : "" });
  }
  if (f.kind === "select") {
    const sel = h("select");
    const opts = f.options(ctx);
    const current = value === null || value === undefined ? "" : value;
    if (!opts.some(([v]) => String(v) === String(current))) opts.push([current, String(current)]);
    for (const [v, l] of opts) sel.append(h("option", { value: String(v), selected: String(v) === String(current) }, l));
    return sel;
  }
  return h("input", {
    type: "number", step: f.kind === "int" ? "1" : "any",
    value: value === null || value === undefined ? "" : String(value),
    placeholder: f.blank ? "empty" : "",
  });
}

function read(f, el) {
  if (f.kind === "vintage") return el.read();
  const raw = el.value.trim();
  if (raw === "") {
    if (f.blank) return null;
    throw new Error(`${f.label} cannot be empty`);
  }
  if (f.kind === "month") {
    if (!/^\d{4}-\d{2}$/.test(raw)) throw new Error(`${f.label} must be a month written as YYYY-MM`);
    return raw;
  }
  if (f.kind === "int") {
    const n = Number(raw);
    if (!Number.isInteger(n)) throw new Error(`${f.label} must be a whole number`);
    return n;
  }
  if (f.kind === "float") {
    const n = Number(raw);
    if (!Number.isFinite(n)) throw new Error(`${f.label} must be a number`);
    return n;
  }
  return raw;
}

// Full form: every field. `values()` returns the complete parameter object.
// Override form: each field has a tick box; `values()` returns only the ticked ones.
export function paramForm(base, ctx, { override = null, readOnly = false } = {}) {
  // One card per group. Ten settings in one undifferentiated grid reads as ten unrelated
  // knobs; in three named groups it reads as the three decisions it actually is.
  const root = h("div", { class: "paramgroups" });
  const controls = new Map();
  const ticks = new Map();
  let group = null, grid = null;
  for (const f of FIELDS) {
    if (f.group !== group) {
      group = f.group;
      grid = h("div", { class: "params" });
      const n = FIELDS.filter((x) => x.group === group).length;
      root.append(h("section", { class: "card" },
        h("div", { class: "card-h" },
          h("h2", null, group),
          h("span", { class: "note" }, GROUP_NOTE[group] || ""),
          h("span", { class: "acts note" }, `${n} field${n === 1 ? "" : "s"}`)),
        h("div", { class: "card-b" }, grid)));
    }
    const isOverridden = override !== null && fieldSet(f, override);
    const value = f.kind === "vintage" ? (isOverridden ? override : base) : (isOverridden ? override[f.name] : base[f.name]);
    const el = control(f, value, ctx);
    setDisabled(el, readOnly || (override !== null && !isOverridden));
    controls.set(f.name, el);
    const id = "p_" + f.name + (override !== null ? "_o" : "");
    if (f.kind === "vintage") el.firstChild.id = id; else el.id = id;
    let labelNode;
    if (override !== null) {
      const tick = h("input", { type: "checkbox", checked: isOverridden, disabled: readOnly, "aria-label": `Override ${f.label}` });
      tick.addEventListener("change", () => {
        setDisabled(el, !tick.checked);
        if (!tick.checked) {
          if (f.kind === "vintage") el.set(base);
          else {
            const b = base[f.name];
            el.value = b === null || b === undefined ? "" : String(b);
          }
        }
      });
      ticks.set(f.name, tick);
      labelNode = h("label", { for: id }, tick, " ", f.label);
    } else {
      labelNode = h("label", { for: id }, f.label);
    }
    grid.append(h("div", { class: "field" }, h("div", { class: "lbl" }, labelNode, helpButton(f.name)), el,
                         h("div", { class: "hint" }, f.hint)));
  }
  return {
    node: root,
    values() {
      const out = {};
      for (const f of FIELDS) {
        if (override !== null && !ticks.get(f.name).checked) continue;
        const v = read(f, controls.get(f.name));
        if (f.kind === "vintage") Object.assign(out, v); else out[f.name] = v;
      }
      return out;
    },
  };
}
