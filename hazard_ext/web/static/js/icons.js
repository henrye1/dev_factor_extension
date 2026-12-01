// Inline SVG icons. Self-contained on purpose: the app is served inside a bank network where
// an icon font from a CDN is both a blocked request and a failure that renders as the word
// "error" in the middle of a sentence. One 24×24 grid, 1.8px strokes, currentColor throughout.

const STROKE = { fill: "none", stroke: "currentColor", "stroke-width": "1.8",
                 "stroke-linecap": "round", "stroke-linejoin": "round" };
const FILL = { fill: "currentColor", stroke: "none" };

// Each entry is a list of parts: a string is a stroked path, a nested list is filled.
const PATHS = {
  // navigation and chrome
  chevron_left:   ["M15 5 8 12l7 7"],
  chevron_right:  ["M9 5l7 7-7 7"],
  arrow_forward:  ["M4 12h15", "M13 6l6 6-6 6"],
  close:          ["M6 6l12 12", "M18 6L6 18"],
  more_horiz:     ["M6 12h.01", "M12 12h.01", "M18 12h.01"],
  open_in_full:   ["M14 4h6v6", "M10 20H4v-6", "M20 4l-7 7", "M4 20l7-7"],

  // actions
  play_arrow:     [["M8 5.5v13l11-6.5z"]],
  add:            ["M12 5v14", "M5 12h14"],
  edit:           ["M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z", "M14.5 6.5l3 3"],
  save:           ["M5 5h11l3 3v11H5z", "M8 5v5h7V5", "M8 19v-5h8v5"],
  delete:         ["M5 7h14", "M9 7V5h6v2", "M7 7l1 12h8l1-12"],
  download:       ["M12 4v11", "M8 11l4 4 4-4", "M5 19h14"],
  upload:         ["M12 19V8", "M8 12l4-4 4 4", "M5 4h14"],
  upload_file:    ["M14 3H7v18h10V8z", "M14 3v5h5", "M12 17v-6", "M10 13l2-2 2 2"],
  tune:           ["M4 7h10", "M18 7h2", "M4 17h4", "M12 17h8", "M16 5v4", "M10 15v4"],
  history:        ["M4 12a8 8 0 1 0 2.3-5.6", "M4 4v4h4", "M12 8v4.5l3 1.8"],

  // people
  person:         ["M12 11a3.4 3.4 0 1 0 0-6.8A3.4 3.4 0 0 0 12 11z", "M5 20c.6-3.6 3.5-5.6 7-5.6s6.4 2 7 5.6"],
  group:          ["M9.5 10.6a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", "M3 19.5c.5-3.1 3.1-4.9 6.5-4.9s6 1.8 6.5 4.9",
                   "M16.5 11a2.6 2.6 0 1 0 0-5.2", "M17 14.8c2.3.4 3.7 2 4 4.7"],
  person_add:     ["M10 11a3.4 3.4 0 1 0 0-6.8A3.4 3.4 0 0 0 10 11z", "M3 20c.6-3.6 3.5-5.6 7-5.6 1.2 0 2.3.2 3.2.6",
                   "M18 14v6", "M15 17h6"],
  person_remove:  ["M10 11a3.4 3.4 0 1 0 0-6.8A3.4 3.4 0 0 0 10 11z", "M3 20c.6-3.6 3.5-5.6 7-5.6 1.2 0 2.3.2 3.2.6",
                   "M15 17h6"],
  logout:         ["M14 5H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h8", "M17 8l4 4-4 4", "M21 12h-10"],

  // status
  check_circle:   ["M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z", "M8 12.2l2.8 2.8L16 9.6"],
  verified:       ["M12 3.5l2.3 2 3-.2.6 3 2.3 2-1.4 2.7 1.4 2.7-2.3 2-.6 3-3-.2-2.3 2-2.3-2-3 .2-.6-3-2.3-2L5.1 15l-1.4-2.7 2.3-2 .6-3 3 .2z",
                   "M9 12.2l2.2 2.2 4-4.2"],
  error:          ["M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z", "M12 7.8v5", "M12 16.1h.01"],
  info:           ["M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z", "M12 11.2v5", "M12 7.9h.01"],
  help:           ["M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z",
                   "M9.6 9.6a2.5 2.5 0 1 1 2.9 2.9v1.4", "M12.4 17.1h.01"],

  radio_button_unchecked: ["M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z"],
  radio_button_checked:   ["M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z",
                           ["M12 15.6a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2z"]],

  // objects
  folder_open:    ["M4 19V6h5.5l2 2.5H20V19z", "M4 19l2.6-7.5H22L19.4 19z"],
  inventory:      ["M5 8h14v12H5z", "M4 4h16v4H4z", "M10 12h4"],
};

const NS = "http://www.w3.org/2000/svg";

/** An inline SVG icon by name, sized in px (default 18). Decorative by default; pass a
 *  `title` to expose it to assistive technology instead. */
export function icon(name, { size = 18, title = "", cls = "" } = {}) {
  const spec = PATHS[name];
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("class", "icon" + (cls ? " " + cls : ""));
  svg.setAttribute("focusable", "false");
  if (title) {
    svg.setAttribute("role", "img");
    const t = document.createElementNS(NS, "title");
    t.textContent = title;
    svg.append(t);
  } else {
    svg.setAttribute("aria-hidden", "true");
  }
  if (!spec) return svg;                       // unknown name: an empty box, never a word
  for (const part of spec) {
    const [ds, attrs] = Array.isArray(part) ? [part, FILL] : [[part], STROKE];
    for (const d of ds) {
      const path = document.createElementNS(NS, "path");
      path.setAttribute("d", d);
      for (const [k, v] of Object.entries(attrs)) path.setAttribute(k, v);
      svg.append(path);
    }
  }
  return svg;
}

export const ICON_NAMES = Object.keys(PATHS);
