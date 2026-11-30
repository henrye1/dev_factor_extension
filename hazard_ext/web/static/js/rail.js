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

/**
 * marks: [{ name, lgd, color, selected }] — the original included, at change 0.
 * origin: the original LGD every change is measured against.
 */
export function lgdRail(marks, origin) {
  const pts = marks.map((m) => ({ ...m, bp: (m.lgd - origin) * 10000 }));
  const lo = Math.min(0, ...pts.map((p) => p.bp));
  const hi = Math.max(0, ...pts.map((p) => p.bp));
  const span = hi - lo || 1;
  const pad = span * 0.12;
  const a = lo - pad, b = hi + pad;
  const at = (bp) => ((bp - a) / (b - a)) * 100;

  // ticks: the two ends and zero, which is always the original
  const ticks = [a, (a + b) / 2, b];
  const axis = h("div", { class: "axis" }, h("div", { class: "bar" }));
  for (const t of ticks) {
    const tk = h("div", { class: "tk" });
    tk.style.left = at(t) + "%";
    const tl = h("div", { class: "tl" }, t === 0 ? "0 bp" : fmtBp(t));
    tl.style.left = at(t) + "%";
    axis.append(tk, tl);
  }

  // Marks are laid out left to right and dropped into the first lane that is clear of the
  // previous mark, so labels never sit on top of each other however close the values are.
  const lanes = h("div", { class: "lanes" });
  const order = [...pts].sort((x, y) => x.bp - y.bp);
  const used = [];
  for (const pnt of order) {
    const x = at(pnt.bp);
    let lane = 0;
    while (used[lane] !== undefined && x - used[lane] < MIN_GAP) lane += 1;
    used[lane] = x;
    const right = x > 62;                       // labels near the right edge read inward
    const mk = h("div", { class: "mk" + (right ? " r" : "") });
    mk.style.left = x + "%";
    mk.style.top = 22 + lane * LANE_H + "px";
    const dot = h("div", { class: "dot" });
    dot.style.background = pnt.color;
    // the stem reaches back up to the axis, so a mark three lanes down is still tied to its
    // place on the scale rather than floating under it
    const stem = h("div", { class: "stem" });
    stem.style.height = (22 + lane * LANE_H) + "px";
    mk.append(dot, stem, h("div", { class: "lab" },
      h("b", null, pnt.name),
      h("span", { class: "v" }, fmt.lgd7(pnt.lgd)),
      h("span", { class: "v" }, pnt.bp === 0 ? "—" : fmtBp(pnt.bp))));
    lanes.append(mk);
  }

  // how far this window is zoomed in, against the 0–1 scale an LGD actually lives on
  const windowBp = (b - a);
  const zoom = Math.round(10000 / windowBp);
  const mag = h("div", { class: "mag" },
    h("span", null, "On 0–1 scale"),
    h("div", { class: "full" }, h("i", { class: "fill" }), h("i", { class: "zoom" })),
    h("span", null, "axis below spans ", h("b", null, windowBp.toFixed(1) + " bp"),
      " (×", zoom.toLocaleString("en-US"), ")"));
  const fill = mag.querySelector(".fill");
  const zoomMark = mag.querySelector(".zoom");
  fill.style.width = Math.min(100, origin * 100) + "%";
  zoomMark.style.left = Math.min(99, origin * 100) + "%";

  lanes.style.height = (28 + (used.length) * LANE_H) + "px";
  return h("div", { class: "rail" },
    h("div", { class: "over" }, "Spread of the LGDs · basis points from original"),
    axis, lanes, mag);
}

function fmtBp(bp) {
  const d = Math.abs(bp) < 10 ? 2 : 1;
  return (bp > 0 ? "+" : bp < 0 ? "−" : "") + Math.abs(bp).toFixed(d);
}
