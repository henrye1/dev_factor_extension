// The headline rail.
//
// The four LGDs on a result agree to three decimal places; the fourth is the deliverable. An
// axis of absolute LGD would put all four marks on the same pixel, so the rail plots the
// *change from the original* in basis points and says, in words, how far it has zoomed in. The
// small 0–1 bar beside it is the honesty check: it shows where that window sits on the scale
// the number actually lives on.

import { h, fmt } from "./ui.js";

const LANE_H = 26;      // vertical step between stacked labels
const MIN_GAP = 26;     // % of the axis two marks must differ by before they are stacked
                        // (a label is name + LGD + change, ~150px on a ~700px axis)

/** Round tick values — 1, 2, 2.5 or 5 times a power of ten — so the axis reads in whole steps
 *  rather than in whatever the data happened to be. */
function ticksFor(a, b, target = 5) {
  const raw = (b - a) / target;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.abs(raw) || 1)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || mag * 10;
  const out = [];
  for (let t = Math.ceil(a / step) * step; t <= b + step * 1e-9; t += step) {
    out.push(Math.abs(t) < step * 1e-6 ? 0 : t);
  }
  return out;
}

/**
 * marks: [{ name, lgd, color, selected }] — the original included, at change 0.
 * origin: the original LGD every change is measured against.
 */
export function lgdRail(marks, origin) {
  const pts = marks.map((m) => ({ ...m, bp: (m.lgd - origin) * 10000 }));
  const lo = Math.min(0, ...pts.map((p) => p.bp));
  const hi = Math.max(0, ...pts.map((p) => p.bp));
  const span = hi - lo || 1;
  const a = lo - span * 0.16, b = hi + span * 0.08;
  const at = (bp) => ((bp - a) / (b - a)) * 100;

  const axis = h("div", { class: "axis" }, h("div", { class: "bar" }));
  for (const t of ticksFor(a, b)) {
    const tk = h("div", { class: "tk" });
    tk.style.left = at(t) + "%";
    const tl = h("div", { class: "tl" }, t === 0 ? "0 bp" : fmtBp(t, true));
    tl.style.left = at(t) + "%";
    axis.append(tk, tl);
  }

  // Marks sit on the axis; their labels drop into the first lane clear of the previous one,
  // so no two labels collide however close the values are.
  const lanes = h("div", { class: "lanes" });
  const order = [...pts].sort((x, y) => x.bp - y.bp);
  const used = [];
  for (const pnt of order) {
    const x = at(pnt.bp);
    let lane = 0;
    while (used[lane] !== undefined && x - used[lane] < MIN_GAP) lane += 1;
    used[lane] = x;
    const right = x > 72;                       // labels near the right edge read inward
    const mk = h("div", { class: "mk" + (right ? " r" : "") });
    mk.style.left = x + "%";
    const dot = h("div", { class: "dot" + (pnt.selected ? " on" : "") });
    dot.style.background = pnt.color;
    const stem = h("div", { class: "stem" });
    stem.style.height = (lane * LANE_H + 12) + "px";
    const lab = h("div", { class: "lab" },
      h("b", null, pnt.name),
      h("span", { class: "v" }, fmt.lgd7(pnt.lgd)),
      h("span", { class: "v" }, pnt.bp === 0 ? "—" : fmtBp(pnt.bp)),
      pnt.selected ? h("span", { class: "pill p-info" }, "Selected") : null);
    lab.style.top = (lane * LANE_H + 16) + "px";
    mk.append(dot, stem, lab);
    lanes.append(mk);
  }
  lanes.style.height = (26 + used.length * LANE_H) + "px";

  // how far this window is zoomed in, against the 0–1 scale an LGD actually lives on
  const windowBp = b - a;
  const zoom = Math.round(10000 / windowBp);
  const mag = h("div", { class: "mag" },
    h("span", null, "On 0–1 scale"),
    h("div", { class: "full" }, h("i", { class: "fill" }), h("i", { class: "zoom" })),
    h("span", null, "axis below spans ", h("b", null, windowBp.toFixed(1) + " bp"),
      " (×", zoom.toLocaleString("en-US"), ")"));
  mag.querySelector(".fill").style.width = Math.min(100, origin * 100) + "%";
  mag.querySelector(".zoom").style.left = Math.min(99, origin * 100) + "%";

  return h("div", { class: "rail" },
    h("div", { class: "railhead" },
      h("div", { class: "over" },
        `Spread of the ${words(pts.length)} LGDs · basis points from original`),
      mag),
    axis, lanes);
}

function words(n) {
  return ["", "one", "two", "three", "four", "five", "six"][n] || String(n);
}

function fmtBp(bp, tick = false) {
  const d = tick ? (Math.abs(bp) < 1 ? 1 : 0) : Math.abs(bp) < 10 ? 2 : 1;
  return (bp > 0 ? "+" : bp < 0 ? "−" : "") + Math.abs(bp).toFixed(d);
}
