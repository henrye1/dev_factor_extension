// The scenario parameter form. Used in full for a scenario and, with a tick box per field,
// for a zip's override.

import { h, clear, segmented } from "./ui.js";
import { helpButton } from "./help.js";
import { COLORS } from "./chart.js";

export const SHAPES = { exp: "Exponential", logn: "Log-normal", ll: "Log-logistic" };
const SHAPE_COLOR = { exp: COLORS.exp, logn: COLORS.logn, ll: COLORS.ll };

// kind: int | float | money | select | shape | text | month ; blank: the field may be left empty
// The names are the workbook's, so a figure on screen can be tied back to the cell it came from;
// the hint underneath is the sentence that would otherwise have to be remembered.
export const FIELDS = [
  { group: "Data", name: "event_type", label: "EventType", kind: "select", blank: true,
    options: (ctx) => [["", `(first) ${ctx.eventTypes[0] || "Lifetime"}`], ...ctx.eventTypes.map((e) => [e, e])],
    def: "the first in the data",
    hint: "Blank = the first EventType in the run-off data." },
  { group: "Data", name: "rate", label: "Rate", kind: "float", blank: true,
    placeholder: (ctx) => `blank → ${ctx.rateDefault}`,
    def: "blank",
    brief: "Discount rate p.a. Blank = the InterestRate in the zip’s debug.json.",
    hint: (ctx) => `Discount rate p.a. Blank = InterestRate in debug.json (${ctx.rateDefault} for ${ctx.rateFrom}).` },
  { group: "Data", name: "vintage_years", label: "Vintage years", kind: "int", blank: true,
    def: "all", placeholder: () => "blank → all",
    hint: "Keep vintages from the last N years before the report date. Blank = all." },
  { group: "Data", name: "report_date", label: "Report month", kind: "month", blank: true,
    placeholder: (ctx) => `blank → ${ctx.monthDefault}`,
    def: "blank",
    brief: "YYYY-MM. Blank = the last month in the zip’s data.",
    hint: (ctx) => `YYYY-MM. Blank = the last month in the data (${ctx.monthDefault}).` },

  { group: "Tail", name: "min_exposure", label: "MinExposure (R)", kind: "money", def: "100,000,000",
    hint: "Credibility cut: a bucket is credible when its exposure is at least this." },
  { group: "Tail", name: "window", label: "Anchor window", kind: "int", def: "12",
    hint: "The last W credible buckets set the level of the tail." },
  { group: "Tail", name: "fit_start", label: "FitStart", kind: "int", def: "24",
    hint: "First month of TermStep 1 used to fit the tail shapes." },
  { group: "Tail", name: "shape", label: "Tail shape", kind: "shape", def: "logn",
    hint: "Exponential, log-normal or log-logistic. All three are fitted; this one is selected." },

  { group: "Horizon", name: "max_bucket", label: "MaxBucket", kind: "int", def: "420",
    hint: "Extension horizon: recoveries are counted to this month." },
  { group: "Horizon", name: "target_ts", label: "TargetTS", kind: "int", def: "300",
    hint: "LGD is produced for TermStep 1 to this TermStep." },

  { group: "Hand-over", name: "cred_pct", label: "Full credibility at", kind: "float", def: "0.10",
    brief: "Share of TermStep 1’s exposure at which an own row is fully credible.",
    hint: "A share, not a percentage: 0.10 = an own row is fully credible once its exposure reaches "
          + "10% of TermStep 1’s. Thinner rows lean on TermStep 1’s curve instead." },
  { group: "Hand-over", name: "ramp", label: "Ramp length", kind: "int", def: "12",
    hint: "The own rows blend into the derived LGD over this many TermSteps before the last own row." },
];

const LABELS = { vintage_years: "Vintage years" };

// what each group of settings is deciding, in the words the help uses
const GROUP_NOTE = {
  Data: "Which rows and months feed the model",
  Tail: "How the curve is fitted and anchored",
  Horizon: "How far the tail is extended",
  "Hand-over": "How the own rows blend into the derived tail",
};

/** Defaults a field's placeholder and hint quote back, so the form can say what blank means. */
export function formContext(datasets) {
  const first = datasets[0] || {};
  const pf = first.profile || {};
  return {
    eventTypes: [...new Set(datasets.flatMap((d) => (d.profile || {}).event_types || []))],
    rateDefault: pf.rate_in_file === null || pf.rate_in_file === undefined ? "the rate in the file" : String(pf.rate_in_file),
    rateFrom: first.name || "the zip",
    monthDefault: pf.report_month_data || "the last month",
  };
}

const text = (v, ctx) => (typeof v === "function" ? v(ctx) : v);

// "last 10 years" / "all"
export function vintageText(params) {
  if (params.vintage_years !== null && params.vintage_years !== undefined) return `last ${params.vintage_years} years`;
  return "all";
}

export function describe(name, value) {
  const f = FIELDS.find((x) => x.name === name);
  const label = f ? f.label : LABELS[name] || name;
  let out = value === null || value === "" || value === undefined ? "empty" : String(value);
  if (typeof value === "number" && Math.abs(value) >= 1000) out = value.toLocaleString("en-US");
  if (name === "shape") out = SHAPES[value] || out;
  return `${label}: ${out}`;
}

/** The text for one form field given a full parameter object. */
export function fieldText(f, params) {
  return describe(f.name, params[f.name]);
}

/** Whether a parameter object (an override) sets a field. */
export function fieldSet(f, params) {
  return Object.prototype.hasOwnProperty.call(params, f.name);
}

/** What one field's value reads as in a table of overrides: "R50.0m", "18", "Log-normal". */
export function valueText(f, value) {
  if (value === null || value === undefined || value === "") return null;
  if (f.kind === "shape") return SHAPES[value] || String(value);
  if (f.kind === "money") {
    const v = Number(value);
    if (Math.abs(v) >= 1e9) return "R" + (v / 1e9).toFixed(1) + "bn";
    if (Math.abs(v) >= 1e6) return "R" + (v / 1e6).toFixed(1) + "m";
    return "R" + v.toLocaleString("en-US");
  }
  return String(value);
}

function setDisabled(el, flag) {
  el.disabled = flag;
  for (const c of el.querySelectorAll ? el.querySelectorAll("select,input,button") : []) c.disabled = flag;
}

/** The three shapes as one control, each in its own colour: the colour is how the shape is
 *  read everywhere else on the page, so it belongs on the control that chooses it. */
function shapeControl(value, onInput) {
  const opts = Object.entries(SHAPES).map(([k, label]) => [k, h("span", null, swatch(k), " ", label)]);
  const seg = segmented(opts, value || "exp", () => onInput && onInput(), "Tail shape");
  seg.classList.add("wide");
  return seg;
}

function swatch(shape) {
  const e = h("span", { class: "sw" });
  e.style.background = SHAPE_COLOR[shape] || COLORS.file;
  return e;
}

function control(f, value, ctx, onInput) {
  const ph = f.placeholder ? text(f.placeholder, ctx) : f.blank ? "empty" : "";
  if (f.kind === "shape") return shapeControl(value, onInput);
  if (f.kind === "month" || f.kind === "money") {
    // both want thousands separators or a YYYY-MM the browser will not reformat, so neither
    // can be type=number or type=month
    const v = value === null || value === undefined ? ""
      : f.kind === "money" ? Number(value).toLocaleString("en-US") : String(value);
    return h("input", { type: "text", value: v, placeholder: ph, inputmode: f.kind === "money" ? "numeric" : "text" });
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
    placeholder: ph,
  });
}

function read(f, el) {
  if (f.kind === "shape") return el.value;
  const raw = String(el.value).trim();
  if (raw === "") {
    if (f.blank) return null;
    throw new Error(`${f.label} cannot be empty`);
  }
  if (f.kind === "month") {
    if (!/^\d{4}-\d{2}$/.test(raw)) throw new Error(`${f.label} must be a month written as YYYY-MM`);
    return raw;
  }
  if (f.kind === "money") {
    const n = Number(raw.replace(/[, ]/g, ""));
    if (!Number.isFinite(n)) throw new Error(`${f.label} must be an amount`);
    return n;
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
  // knobs; in four named groups it reads as the four decisions it actually is.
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
          h("h3", null, group),
          h("span", { class: "note" }, GROUP_NOTE[group] || ""),
          h("span", { class: "acts note" }, `${n} field${n === 1 ? "" : "s"}`)),
        h("div", { class: "card-b" }, grid)));
    }
    const isOverridden = override !== null && fieldSet(f, override);
    const value = isOverridden ? override[f.name] : base[f.name];
    const el = control(f, value, ctx);
    setDisabled(el, readOnly || (override !== null && !isOverridden));
    controls.set(f.name, el);
    const id = "p_" + f.name + (override !== null ? "_o" : "");
    if (f.kind === "shape") el.setAttribute("aria-labelledby", id + "_l"); else el.id = id;
    let labelNode;
    if (override !== null) {
      const tick = h("input", { type: "checkbox", checked: isOverridden, disabled: readOnly, "aria-label": `Override ${f.label}` });
      tick.addEventListener("change", () => {
        setDisabled(el, !tick.checked);
        if (!tick.checked) {
          const b = base[f.name];
          if (f.kind === "shape") el.setValue(b);
          else el.value = b === null || b === undefined ? "" : String(b);
        }
      });
      ticks.set(f.name, tick);
      labelNode = h("label", { for: id, id: id + "_l" }, tick, " ", f.label);
    } else {
      labelNode = h("label", { for: id, id: id + "_l" }, f.label);
    }
    grid.append(h("div", { class: "field" }, h("div", { class: "lbl" }, labelNode, helpButton(f.name)), el,
                         h("div", { class: "hint" }, text(f.hint, ctx))));
  }
  return {
    node: root,
    values() {
      const out = {};
      for (const f of FIELDS) {
        if (override !== null && !ticks.get(f.name).checked) continue;
        out[f.name] = read(f, controls.get(f.name));
      }
      return out;
    },
  };
}


/** What a value reads as in a column of values: the long form, with separators. */
export function plainText(f, value, ctx) {
  if (value === null || value === undefined || value === "") {
    if (f.placeholder) return text(f.placeholder, ctx);
    if (f.name === "event_type") return `blank \u2192 ${(ctx.eventTypes || [])[0] || "the first"}`;
    return "blank";
  }
  if (f.kind === "shape") return SHAPES[value] || String(value);
  if (f.kind === "money") return Number(value).toLocaleString("en-US");
  return String(value);
}

function setValue(f, el, v) {
  if (f.kind === "shape") { el.setValue(v || "exp"); return; }
  if (v === null || v === undefined) { el.value = ""; return; }
  el.value = f.kind === "money" ? Number(v).toLocaleString("en-US") : String(v);
}

/**
 * The assumptions as one table: what the scenario says, whether this zip departs from it, and
 * what it says instead. The form it replaces showed ten boxes already full of the scenario's
 * values, which reads as ten things about to be changed rather than ten things being followed.
 *
 * `onChange` fires whenever a tick or a value moves, so a caller can keep a summary in step.
 * `values()` returns only the ticked settings.
 */
export function overrideTable(base, ctx, { override = {}, owner = "this zip", onChange = null,
                                           readOnly = false } = {}) {
  const controls = new Map(), ticks = new Map();
  const tbody = h("tbody");
  let group = null;
  for (const f of FIELDS) {
    if (f.group !== group) {
      group = f.group;
      tbody.append(h("tr", { class: "grouprow" }, h("td", { colspan: 4, class: "l" },
        h("span", { class: "over" }, group),
        h("span", { class: "gn" }, " \u00b7 " + (GROUP_NOTE[group] || "")))));
    }
    const on = Object.prototype.hasOwnProperty.call(override, f.name);
    const fire = () => onChange && onChange();
    const el = control(f, on ? override[f.name] : base[f.name], ctx, fire);
    el.setAttribute("aria-label", `${f.label} for ${owner}`);
    if (!readOnly && f.kind !== "shape") {
      el.addEventListener("change", fire);
      el.addEventListener("input", fire);
    }
    const cell = h("td", { class: "l ownval" });
    const tick = h("input", { type: "checkbox", checked: on, disabled: readOnly,
                              "aria-label": `Give ${owner} its own ${f.label}` });
    const tr = h("tr", null,
      h("td", { class: "l nm" }, f.label, " ", helpButton(f.name)),
      h("td", { class: "l" }, plainText(f, base[f.name], ctx)),
      h("td", { class: "tick" }, tick),
      cell);
    const paint = () => {
      clear(cell);
      tr.classList.toggle("own", tick.checked);
      cell.append(tick.checked ? el : h("span", { class: "mut" }, "follows scenario"));
    };
    tick.addEventListener("change", () => {
      if (!tick.checked) setValue(f, el, base[f.name]);
      paint();
      fire();
    });
    paint();
    tbody.append(tr);
    controls.set(f.name, el);
    ticks.set(f.name, tick);
  }

  const node = h("div", { class: "scroll" }, h("table", { class: "assump" },
    h("thead", null, h("tr", null,
      h("th", { class: "l" }, "Assumption"),
      h("th", { class: "l" }, "Scenario value"),
      h("th", { class: "tick" }, `${owner}\u2019s own`),
      h("th", { class: "l" }, `${owner} value`))),
    tbody));

  const values = () => {
    const out = {};
    for (const f of FIELDS) {
      if (!ticks.get(f.name).checked) continue;
      out[f.name] = read(f, controls.get(f.name));
    }
    return out;
  };

  return {
    node,
    values,
    /** [{label, from, to}] for every ticked setting whose value actually moved. */
    changed() {
      const out = [];
      for (const f of FIELDS) {
        if (!ticks.get(f.name).checked) continue;
        let v;
        try { v = read(f, controls.get(f.name)); } catch { continue; }
        if (String(v) === String(base[f.name] === undefined ? null : base[f.name])) continue;
        out.push({ name: f.name, label: f.label,
                   from: valueText(f, base[f.name]) || "blank",
                   to: valueText(f, v) || "blank" });
      }
      return out;
    },
    /** The names of the ticked settings, whether or not their value moved. */
    ticked() {
      return FIELDS.filter((f) => ticks.get(f.name).checked).map((f) => f.name);
    },
  };
}
