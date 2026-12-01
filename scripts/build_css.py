"""Build app.css from the prototype's own stylesheet.

The prototype is the specification. Rather than re-deriving its look by hand, its CSS is taken
verbatim as the core, with three substitutions the app needs:

  - its Google Fonts link becomes self-hosted @font-face rules (strict CSP, bank network);
  - its Material Symbols icon font (.ms) becomes inline SVG sizing (.icon);
  - its prototype-only chrome (#proto, #dlgWrap, [data-page]) is dropped.

Everything after that is additive: aliases that map the app's existing class names onto the
prototype's, and the components a live app has that a mock does not — dialogs, the busy
indicator, toasts, uploads, charts.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROTO = ROOT / "design-brief" / "lgd-tail-prototype.html"
OUT = ROOT / "hazard_ext" / "web" / "static" / "app.css"

# The prototype's stylesheet is the one <style> block in its head. Read it from the copy kept
# in the repo, so a later design drop is picked up by re-running this and nothing else.
html = PROTO.read_text(encoding="utf-8")
proto = html[html.index("<style>") + len("<style>"):html.index("</style>")].strip()

# drop the rules that only exist to drive the prototype's own page switcher and dialog shim
DROP_PREFIXES = ("[data-page]", "body:not(.att)", "body.att", "#dlgWrap", "#proto", "#toast",
                 ".ms{", ".app{", "body{")
kept = []
for line in proto.split("\n"):
    if any(line.startswith(p) for p in DROP_PREFIXES):
        continue
    kept.append(line)
core = "\n".join(kept).strip()

# The prototype calls the summit's number column .num; this app calls every numeric table
# cell .num. Rename the prototype's, so a display:flex meant for one column does not land
# on nine hundred table cells.
OLD = ".num{padding:18px 20px;"
assert OLD in core, "prototype .num rule not found"
core = core.replace(OLD, ".headline{padding:18px 20px;")

WEIGHTS = (400, 500, 600, 700, 800)
LATIN = ("U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, "
         "U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, "
         "U+FEFF, U+FFFD")
GREEK = "U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF"
faces = []
for w in WEIGHTS:
    for subset, rng in (("latin", LATIN), ("greek", GREEK)):
        faces.append(
            '@font-face { font-family: "Source Sans 3"; font-style: normal; font-weight: %d;\n'
            '  font-display: swap; src: url("fonts/source-sans-3-%s-%d.woff2") format("woff2");\n'
            '  unicode-range: %s; }' % (w, subset, w, rng))

HEAD = '''/* LGD Tail Extension — analyst workbench.

   The core of this stylesheet is the design prototype's own CSS, taken verbatim so the app
   matches it rather than approximates it. Three substitutions were needed to run it for real:
   the fonts are self-hosted rather than fetched from Google (the app ships
   default-src 'self', and on a bank network a blocked icon font renders as the word "error"
   mid-sentence), the icon font is replaced by inline SVG, and the prototype's own page
   switcher is dropped. Everything below the prototype's rules is additive. */

/* ------------------------------------------------------------------- fonts */
%s

/* -------------------------------------------------- the prototype's own CSS */
body { margin: 0; background: #f9faf9; }
body, .app {
  font-family: "Source Sans 3", "Source Sans Pro", "Segoe UI", system-ui, sans-serif;
  color: #020205; font-size: 14px; line-height: 1.4; font-weight: 500;
  font-variant-numeric: tabular-nums; background: #f9faf9;
}
.icon { flex: none; vertical-align: middle; }
.btn .icon { width: 18px; height: 18px; }

%s
''' % ("\n".join(faces), core)

TAIL = r'''

/* ===================================================== the app on top of it */
/* The views were written before the prototype existed and use their own class names. These
   map them onto the rules above rather than duplicating them. */
.topbar { height: 50px; background: #0b188f; color: #f9faf9; display: flex; align-items: center;
          gap: 16px; padding: 0 20px; flex-wrap: wrap; }
.brand { text-decoration: none; color: #f9faf9; }
.card.flat > .card-b { padding: 0; overflow: hidden; border-radius: 7px; }
.crumbs { color: #ebf7e8; font-size: 14px; display: flex; gap: 6px; align-items: center;
          flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; }
.crumbs a { color: #ebf7e8; text-decoration: none; }
.crumbs a:hover { text-decoration: underline; }
.crumbs .sep { opacity: .6; }
.topbar .user { display: flex; gap: 4px; align-items: center; }
.topbar .user a, .topbar .user button {
  color: #f9faf9; background: none; border: 0; font: inherit; font-size: 14px; padding: 6px 10px;
  display: flex; gap: 6px; align-items: center; text-decoration: none; cursor: pointer;
}
.topbar .user a:hover, .topbar .user button:hover { text-decoration: underline; }
main { max-width: 1440px; margin: 0 auto; padding: 20px 24px 60px;
       display: flex; flex-direction: column; gap: 20px; width: 100%; }
main.bare { max-width: none; padding: 0; }
main.busy { opacity: .6; }
.page { display: flex; flex-direction: column; gap: 20px; }

/* buttons: the app writes .btn / .btn.primary, the prototype .btn-s / .btn-p */
.btn { background: #fff; color: #0b188f; border: 1px solid #b6badd; }
.btn:hover { border-color: #0b188f; text-decoration: none; }
.btn.primary { background: #0b188f; color: #fff; border-color: #0b188f; }
.btn.primary:hover { background: #08117c; }
.btn.ghost { background: none; border-color: transparent; padding: 0 8px; }
.btn.ghost:hover { border-color: #b6badd; }
.btn.danger { background: #fff; color: #d20101; border-color: #f5c6cb; }
.btn:disabled { opacity: .5; cursor: default; }
.ib:hover { border-color: #0b188f; }
.ib:disabled { opacity: .4; cursor: default; }
.help:hover { background: #f4f5fa; border-color: #0b188f; }

/* tables: the app writes plain <table>, the prototype .t */
table { border-collapse: collapse; width: 100%; font-size: 13px; }
th { font-size: 12px; font-weight: 600; color: #4a4a55; text-align: right; padding: 6px 10px;
     background: #f4f5fa; border-bottom: 1px solid #dbe3f1; white-space: nowrap;
     letter-spacing: -.01em; position: sticky; top: 0; z-index: 1; }
td { padding: 5px 10px; border-bottom: 1px solid #f2f2f2; text-align: right; white-space: nowrap; }
th.l, td.l { text-align: left; }
tbody tr:hover td { background: #f0f0f0; }
tr.sel td, td.sel { background: #e2e3f2; font-weight: 700; }
tr.derived td { color: #4a4a55; }
tr.gap td { background: #f9faf9; font-size: 12px; text-align: left; color: #707070; }
th.fz, td.fz { position: sticky; left: 0; background: #fff; font-weight: 600;
               border-right: 1px solid #dbe3f1; z-index: 1; }
th.fz { background: #f4f5fa; z-index: 2; }
th.colgrp { text-align: center; color: #0b188f; font-weight: 700; background: #eceef7;
            border-left: 1px solid #dbe3f1; }
th.colgrp.blank { background: #f4f5fa; border-left: 0; }
th.g, td.g { border-left: 1px solid #dbe3f1; }
.tablewrap { overflow: auto; max-height: 560px; }
.tablewrap.plain { max-height: none; }
.empty { color: #707070; padding: 1.2rem .2rem; }

/* inputs: the app writes bare <input>, the prototype .inp */
input, select, textarea { height: 34px; border: 1px solid #b6badd; border-radius: 5px;
  padding: 0 10px; font: inherit; font-size: 14px; background: #fff; color: #020205; width: 100%;
  font-variant-numeric: tabular-nums; }
textarea { height: auto; padding: 8px 10px; }
input[type="checkbox"], input[type="radio"] { width: auto; height: auto; }
label { display: block; font-size: 12px; color: #4a4a55; font-weight: 600; margin-bottom: 4px; }
.field { margin-bottom: 0; }
.field label { display: flex; gap: 6px; align-items: center; margin: 0; }
.lbl { display: flex; gap: 6px; align-items: center; font-size: 12px; color: #4a4a55;
       font-weight: 600; margin-bottom: 4px; }
.lbl label { margin: 0; }
.row { display: flex; gap: 12px; align-items: flex-end; flex-wrap: wrap; }
.row > .field { flex: 1; min-width: 160px; }

/* edit assumptions -------------------------------------------------------- */
dialog .card-h { align-items: flex-start; }
dialog .card-h .ib.x { margin-left: auto; }
.assumpdlg .card-b { padding: 0 20px; }
.assumpdlg table.assump { width: 100%; border-collapse: collapse; font-size: 13px; }
.assumpdlg .assump th { font-size: 12px; font-weight: 600; color: #4a4a55; text-align: right;
                        padding: 10px; background: #f4f5fa; border-bottom: 1px solid #dbe3f1;
                        position: sticky; top: 0; z-index: 1; white-space: nowrap; }
.assumpdlg .assump th.l, .assumpdlg .assump td.l { text-align: left; }
.assumpdlg .assump td { padding: 7px 10px; border-bottom: 1px solid #f2f2f2; }
.assumpdlg .assump td.nm { font-weight: 600; white-space: nowrap; }
.assumpdlg .assump th.tick, .assumpdlg .assump td.tick { text-align: center; width: 110px; }
.assumpdlg .assump td.tick input { width: 16px; height: 16px; accent-color: #0b188f; margin: 0; }
.assumpdlg .assump td.ownval { width: 240px; }
.assumpdlg .assump td.ownval input, .assumpdlg .assump td.ownval select { height: 30px; font-weight: 700; }
/* a row this zip departs on is tinted, as it is everywhere else the departure is shown */
.assumpdlg .assump tr.own td { background: #e2e3f2; border-bottom-color: #d2d4ea; }
.assumpdlg .assump tr.own td.ownval input, .assumpdlg .assump tr.own td.ownval select {
  border-color: #0b188f; }
.assumpdlg .grouprow td { background: #f9faf9; padding-top: 10px; border-bottom: 0; }
.assumpdlg .grouprow .gn { text-transform: none; letter-spacing: 0; font-weight: 500;
                           font-size: 12px; color: #707070; }
.assumpdlg .grouprow .over { display: inline; }
.assumpdlg .seg.wide { display: flex; width: 100%; }
.assumpdlg .seg.wide button { flex: 1; justify-content: center; gap: 4px; font-size: 11px; }

/* which zips a save touches, chosen before it happens rather than read off a button label */
dialog .foot.scopefoot { display: flex; flex-direction: column; flex-wrap: nowrap;
                         gap: 12px; align-items: stretch; justify-content: flex-start;
                         background: #f9faf9; }
.scopes { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
          gap: 12px; align-items: start; }
.scope { display: flex; flex-direction: column; gap: 6px; text-align: left; font: inherit;
         padding: 13px 15px; border-radius: 5px; cursor: pointer; background: #fff;
         border: 1px solid #b6badd; color: #020205; }
.scope[aria-checked="true"] { border: 2px solid #0b188f; padding: 12px 14px; }
.scope .hd { display: flex; gap: 8px; align-items: center; font-weight: 700; font-size: 14px;
             color: #0b188f; }
.scope .what { font-size: 13px; color: #4a4a55; }
.scope .nums { display: flex; gap: 16px; font-size: 13px; flex-wrap: wrap; }
.scope .nums .warn { color: #856404; background: none; border: 0; }
.scopefoot .row2 { display: flex; gap: 8px; justify-content: flex-end; align-items: center;
                   flex-wrap: wrap; }
.scopefoot .row2 .grow { margin-right: auto; flex: 1; min-width: 0; }

/* members and curves ------------------------------------------------------ */
/* an index down the side, like help, because four sections is enough to lose your place in */
.sidepage { display: flex; gap: 20px; flex-wrap: wrap; align-items: flex-start; }
.sectnav { flex: 0 1 200px; display: flex; flex-direction: column; gap: 2px; font-size: 14px;
           position: sticky; top: 20px; }
.sectnav a { padding: 8px 12px; text-decoration: none; border-radius: 3px; color: #0b188f; }
.sectnav a:hover { background: #f4f5fa; }
.sectnav a.on { background: #e2e3f2; font-weight: 700; }
.sidemain { flex: 999 1 720px; min-width: 0; display: flex; flex-direction: column; gap: 20px; }

.cmpbody { display: flex; flex-direction: column; gap: 16px; }
.cmpctl { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
.cmpctl .seg { height: 34px; }
.cmpctl .seg button { flex: 1; justify-content: center; }
/* the two small tables under the chart: side by side while there is room for both */
.twoup { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
         gap: 16px; align-items: start; }
.twoup .over { margin-bottom: 6px; }
.rolesel { width: 120px; height: 28px; padding: 0 6px; }
.who .ln { flex: none; }

.projbody { display: flex; flex-direction: column; gap: 14px; }
.renamerow { display: flex; gap: 16px; align-items: flex-end; flex-wrap: wrap; }
.renamerow .field { flex: 1 1 320px; }
/* the one action on this page that cannot be undone, fenced off from the one that can */
.dangerrow { display: flex; gap: 12px; align-items: center; flex-wrap: wrap;
             border-top: 1px solid #f8d7da; padding-top: 14px; }
.dangerrow b { color: #d20101; }
.dangerrow .lbl { margin: 2px 0 0; font-weight: 500; color: #707070; }
.dangerrow .grow { flex: 1; min-width: 0; }

/* users ------------------------------------------------------------------ */
/* three boxes and the button that uses them, on one line */
.makeuser { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
            gap: 16px; align-items: end; }
.makeuser .field label { white-space: nowrap; }
.who { display: inline-flex; gap: 8px; align-items: center; }
/* a deactivated account is still listed, but it is not a live account */
tr.off td { color: #707070; }
tr.off td.fz { color: #707070; }
.btn.ghost.danger { color: #d20101; border-color: transparent; background: none; }
.btn.ghost.danger:hover { color: #a40000; }
@media (max-width: 820px) { .makeuser { grid-template-columns: minmax(0, 1fr); } }

/* scenario editor ------------------------------------------------------- */
/* name takes a line's worth, the description the rest: they are not equal fields */
.namerow { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 20px; }
.params .field .seg.wide { display: flex; width: 100%; }
.params .field .seg.wide button { flex: 1; justify-content: center; gap: 5px; }
.params .field .seg.wide button[aria-pressed="false"] .sw { opacity: 1; }

/* what a save will cost, said in the line before the thing that costs it */
.infoline { display: flex; gap: 8px; align-items: flex-start; font-size: 13px; color: #4a4a55; }
.infoline > svg { color: #0b188f; flex: none; margin-top: 1px; }

/* a zip's own value stands out of the row of dots that is everything it follows */
.overrides td:has(> .own) { background: #e2e3f2; font-weight: 700; }
.overrides td .rowacts { align-items: center; }
.overrides td .btn { height: 26px; padding: 0 10px; }
.tfoot { font-size: 12px; color: #707070; }

/* project hub ------------------------------------------------------------ */
/* the one row that says what the matrix is showing, and what its marks mean */
.showbar { display: flex; gap: 6px; flex-wrap: wrap; align-items: center;
           padding: 8px 15px; border-bottom: 1px solid #f2f2f2; font-size: 12px; }
.showbar .mxlegend { margin-left: auto; margin: 0 0 0 auto; padding: 0; border: 0; }
.showbar .lbl { margin: 0; }
.pill.chipbtn { text-transform: none; letter-spacing: 0; font-weight: 600; cursor: pointer;
                font-family: inherit; height: 22px; }
.pill.chipbtn:hover { border-color: #0b188f; }
.mxbody { padding: 12px 15px; }
.cell.on { border-color: #0b188f; box-shadow: 0 0 0 2px #0b188f; }
.cell .l1 { overflow: hidden; }
.cell .l1 .v { flex: none; }
.cell .l1 .tag { min-width: 0; overflow: hidden; }
.cell.att .l1 { text-decoration: none; }
.cell.att .l1 .v { text-decoration: underline dotted #b07d00 1.5px; text-underline-offset: 3px; }
.cell .l2 { justify-content: space-between; }
.cell .l2 .tag { margin-left: 0; }
.mx th .mut { font-weight: 500; }
/* in the grid the swatch is a marker beside a number, not a key in a legend */
.mx .sw { width: 8px; height: 8px; }
.mxside .pair { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
.mxside .pair .r { text-align: right; }
.mxside .cap { font-size: 12px; color: #4a4a55; font-weight: 600; }
.mxside .lgd { font-size: 24px; }
.mxside .chg { font-size: 20px; font-weight: 700; }
.mxside .stat { display: flex; gap: 6px; align-items: center; }
.mxside .card-b .btn { justify-content: center; }

/* a panel hung off a button: matrix filters, a row's less-used actions */
.menu { position: absolute; z-index: 60; background: #fff; border: 1px solid #b6badd;
        border-radius: 6px; box-shadow: 0 8px 24px #0b188f29; padding: 4px; min-width: 160px; }
.menu .mlist { max-height: 320px; overflow: auto; }
.menu .mi { display: flex; align-items: center; gap: 8px; width: 100%; padding: 6px 8px;
            border: 0; background: none; font: inherit; font-size: 13px; color: #020205;
            text-align: left; cursor: pointer; border-radius: 4px; text-decoration: none; }
.menu .mi:hover, .menu .mi:focus-visible { background: #f4f5fa; }
.menu .mi.danger { color: #d20101; }
.menu .mi input { width: 14px; height: 14px; flex: none; margin: 0; }
.menu hr { border: 0; border-top: 1px solid #f2f2f2; margin: 4px 0; }
.menu .mfoot { display: flex; gap: 10px; padding: 6px 8px 2px; border-top: 1px solid #f2f2f2; }
.menu .mfoot button { font-size: 12px; text-transform: uppercase; letter-spacing: .03em;
                      font-weight: 700; color: #0b188f; }

/* zips and scenarios, read side by side until the window is too narrow for both */
.hubgrid { display: grid; grid-template-columns: repeat(auto-fit, minmax(560px, 1fr)); gap: 20px; }
.card-h .cnt { font-weight: 500; color: #707070; }
.card-h .note { font-size: 12px; color: #707070; font-weight: 500; }
.card-h .acts .acts { display: contents; }
.card-h select { width: auto; min-width: 150px; height: 30px; padding: 0 8px; }
.card-h input[type=number] { width: 90px; height: 30px; }
.rowacts { display: flex; gap: 4px; justify-content: flex-end; }
/* the name of a row is the row: it reads as the heading it is, and is a link besides */
.t .fz a, td.fz a { color: inherit; text-decoration: none; }
.t .fz a:hover, td.fz a:hover { text-decoration: underline; }
tr.rownote td { background: #fff8f8; color: #d20101; font-size: 12px; text-align: left; }
tr.rownote td svg { vertical-align: -3px; }
.res .warn { color: #856404; background: none; border: 0; }
.res .bad { color: #d20101; }
.vh { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.drop .grow { flex: 1; min-width: 0; }
.drop > svg { color: #0b188f; flex: none; }
.drop .link { color: #0b188f; text-decoration: underline; }
.drop .lbl { margin: 2px 0 0; font-weight: 500; color: #707070; }

/* a chart whose legend stands beside the plot rather than above it */
.chart .cbody { display: grid; grid-template-columns: minmax(0, 1fr) 260px; gap: 20px;
                align-items: start; }
.chart .cbody .legend { flex-direction: column; align-items: flex-start; gap: 8px; font-size: 13px; }
.chart .cbody .legend button { text-align: left; padding: 4px 0; }
.chart .cbody .legend .lbl { font-weight: 500; color: #707070; margin: 0; display: block; }
@media (max-width: 900px) { .chart .cbody { grid-template-columns: minmax(0, 1fr); } }

/* projects list: the name carries the row, its description sits under it in small grey */
.page.narrow { max-width: 1100px; width: 100%; margin: 0 auto; }
.pcell { padding: 10px 12px; }
.pname { font-weight: 700; font-size: 15px; text-decoration: none; }
.psub { font-size: 12px; color: #707070; font-weight: 500; margin-top: 2px; }
.card.dashed { border-style: dashed; }
.card-b.empty { display: flex; gap: 14px; align-items: center; }
.card-b.empty > svg { color: #0b188f; flex: none; }
.card-b.empty .grow { flex: 1; min-width: 0; }
a.ib { text-decoration: none; }

/* page head, status chips, small type */
.pagehead { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 16px;
            align-items: start; }
.pagehead > :first-child { min-width: 0; }
.pagehead .actions { justify-self: end; align-self: start; }
.pagehead .sub { color: #4a4a55; margin-top: 3px; font-size: 13px; }
h1 { margin: 0; font-size: 24px; line-height: 31px; font-weight: 800; color: #0b188f; }
h1 .reg { font-weight: 500; }
h3 { margin: 0; font-size: 15px; font-weight: 700; color: #020205; }
p { margin: 0 0 .7rem; max-width: 78ch; }
.actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.muted { color: #707070; }
.small { font-size: 12px; }
.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.bad { color: #d20101; }
.chk.pass { color: #155724; border-color: #c3e6cb; background: #d4edda; }
.chk.warn { color: #856404; border-color: #ffba31; background: #fff3cd; }
.chk.fail { color: #721c24; border-color: #f5c6cb; background: #f8d7da; }
.summit .headline { padding: 18px 20px; border-right: 1px solid #dbe3f1; display: flex;
                    flex-direction: column; gap: 10px; }
.summit .headline hr { border: 0; border-top: 1px solid #dbe3f1; margin: 4px 0 2px; }
.railhead { display: flex; align-items: baseline; gap: 16px; flex-wrap: wrap; }
.railhead .mag { margin-left: auto; }
.rail .axis { margin: 10px 70px 0 10px; height: 26px; }
.rail .axis .bar { top: auto; bottom: 0; }
.rail .axis .tk { top: auto; bottom: 0; height: 7px; }
.rail .axis .tl { top: 0; }
.mk .dot.on { box-shadow: 0 0 0 1px #0b188f, 0 0 0 4px #0b188f33; }
.grp .kv { grid-template-columns: repeat(auto-fill, minmax(152px, 1fr)); }
.grp .hint { margin-top: auto; padding-top: 4px; }
.grp .over { display: flex; align-items: center; gap: 8px; }
.grp .over .acts { margin-left: auto; }
.ctx b { color: #020205; font-weight: 600; }

/* charts */
.charts { align-items: start; }
.charts .stack { display: flex; flex-direction: column; gap: 18px; min-width: 0; }
.sparks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.ch .head { display: flex; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
.ch .head .ctl { margin-left: auto; display: flex; gap: 6px; align-items: center; }
.ch svg { display: block; width: 100%; height: auto; }
.ch .ctl .seg button { height: 26px; padding: 0 9px; }
.ch .ctl input { width: 72px; height: 26px; }
.legend button { background: none; border: 0; font: inherit; font-size: 12px; color: inherit;
                 cursor: pointer; display: inline-flex; align-items: center; gap: 5px; padding: 0; }
.legend button[aria-pressed="false"] { opacity: .35; text-decoration: line-through; }
.legend .key { display: inline-block; width: 16px; height: 0; border-top: 2.5px solid currentColor;
               vertical-align: 3px; flex: none; }
.legend .key.dash { border-top-style: dashed; }
.legend .key.dot { width: 9px; height: 9px; border: 0; border-radius: 50%;
                   background: currentColor; vertical-align: 0; }
.tip { position: absolute; z-index: 5; background: #fff; border: 1px solid #dbe3f1;
       border-radius: 5px; padding: 6px 8px; font-size: 12px; pointer-events: none;
       box-shadow: 0 2px 6px #0b188f22; }
.chart { position: relative; }

/* matrix */
.mxwrap { display: flex; gap: 16px; align-items: flex-start; flex-wrap: wrap; }
.mxscroll { flex: 1 1 640px; min-width: 0; overflow: auto; }
.mx th { background: none; border: 0; position: static; white-space: normal; }
.mx td { padding: 0; border: 0; background: none; }
.mx tbody tr:hover td { background: none; }
.cell:hover, .cell:focus-visible { border-color: #0b188f; }
.cell .bar { height: 3px; background: #f2f2f2; width: 100%; position: relative; margin-top: auto; }
.cell .bar i { position: absolute; right: 0; top: 0; bottom: 0; background: #0b188f; }
.cell.none { border-style: dashed; cursor: default; color: #707070; }
.cell.att { background: #fffdf5; border-color: #ffba31; }
.cell.att .l1 { text-decoration: underline dotted; text-underline-offset: 3px; }
.cell.stale { background: repeating-linear-gradient(135deg, #fff, #fff 6px, #f4f5fa 6px, #f4f5fa 12px); }
.tag.att { color: #856404; background: #fff3cd; border-color: #ffba31; }
.tag.stale { color: #856404; background: #fff; border-color: #ffba31; border-style: dashed; }
.tag.ovr { color: #0b188f; background: #fff; border-color: #b6badd; }
.tag.err { color: #721c24; background: #f8d7da; border-color: #f5c6cb; }
.mxside { flex: 0 1 320px; min-width: 280px; display: flex; flex-direction: column; gap: 12px; }
/* the cell the grid is pointing at: a card, outlined so it reads as the answer to the grid */
.mxside > .card { border-color: #0b188f; }
.mxside .card-h { flex-wrap: wrap; }
.mxside .card-h .note { flex-basis: 100%; }
.mxside .card-b { display: flex; flex-direction: column; gap: 10px; }
.mxside .lgd { font-size: 26px; font-weight: 700; color: #0b188f; line-height: 1; }
.mxside .hint { font-size: 12px; color: #707070; }
.mxlegend { display: flex; flex-wrap: wrap; gap: 6px 14px; font-size: 12px; color: #4a4a55;
            align-items: center; }
.mxlegend > span { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.mxlegend .tag { margin-left: 0; }

/* table controls */
.tbar { display: flex; }
.toggles { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.seg-chip { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 9px;
            border: 1px solid #b6badd; border-radius: 12px; background: #fff; color: #020205;
            font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
.seg-chip[aria-pressed="false"] { color: #707070; background: #f4f5fa; text-decoration: line-through; }

/* the scenario form: one card per group */
.paramgroups { display: grid; grid-template-columns: repeat(auto-fit, minmax(330px, 1fr));
               gap: 16px; align-items: start; }
.paramgroups .params { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; }
dialog .paramgroups { grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); }
.vintage { display: grid; gap: 6px; }
.vintage [hidden] { display: none; }

/* notices, dropzone, uploads, filters */
.notice { display: flex; gap: 10px; align-items: flex-start; padding: 12px 14px;
          border: 1px solid #ffba31; border-radius: 5px; background: #fff3cd; color: #856404; }
.notice .grow { flex: 1; min-width: 0; }
.notice.error { background: #f8d7da; border-color: #f5c6cb; color: #721c24; }
.notice.info { background: #f4f5fa; border-color: #0b188f26; color: #4a4a55; }
.drop input[type=file] { display: none; }
.drop.busy { opacity: .6; }
.uploads { list-style: none; margin: 10px 0 0; padding: 0; font-size: 13px; display: grid; gap: 4px; }
.uploads li { display: flex; gap: 10px; justify-content: space-between; }
.uploads li.good { color: #155724; }
.uploads li.bad { color: #721c24; }
.filters { display: grid; gap: 6px; margin: 10px 0 12px; }
.filterrow { display: flex; flex-wrap: wrap; gap: 6px 10px; align-items: center; }
label.chip.filter { display: inline-flex; align-items: center; gap: 6px; height: 22px;
                    padding: 0 9px; border: 1px solid #b6badd; border-radius: 11px; cursor: pointer;
                    font-size: 12px; font-weight: 600; color: #020205; margin: 0; }
label.chip.filter input { margin: 0; }
label.chip.filter:has(input:not(:checked)) { color: #707070; text-decoration: line-through; }
.filterrow button.link { font-size: 12px; text-transform: uppercase; letter-spacing: .03em;
                         font-weight: 700; }

/* dialog, toast, busy */
dialog { border: 1px solid #0b188f26; border-radius: 5px; padding: 0; max-width: 560px;
         width: calc(100vw - 32px); color: #020205; font: inherit; }
dialog.wide { max-width: 1040px; }
dialog::backdrop { background: #0b188fcc; }
dialog .card-h { border-radius: 0; }
dialog .card-b { max-height: calc(100vh - 220px); overflow: auto; }
dialog .foot { display: flex; gap: 8px; justify-content: flex-end; padding: 12px 15px;
               border-top: 1px solid #dbe3f1; background: #f4f5fa; flex-wrap: wrap; }
.scope { display: flex; flex-direction: column; gap: 6px; text-align: left; font: inherit;
         padding: 13px 15px; border-radius: 5px; cursor: pointer; background: #fff;
         border: 1px solid #b6badd; color: #020205; }
.scope[aria-checked="true"] { border: 2px solid #0b188f; padding: 12px 14px; }
.scope .t { font-weight: 700; }
.scope .d { font-size: 12px; color: #707070; }
#toast { position: fixed; right: 20px; bottom: 20px; z-index: 70; background: #020205; color: #fff;
         padding: 10px 14px; font-size: 13px; display: none; gap: 8px; align-items: center; }
#toast.on { display: flex; }
#toast.bad { background: #d20101; }
#busy { display: none; }
#busy.on { display: block; }
#busy .bar { position: fixed; left: 0; top: 0; height: 3px; width: 100%; z-index: 80;
             background: linear-gradient(90deg, #0b188f 0 30%, transparent 30%);
             background-size: 300% 100%; animation: slide 1.1s linear infinite; }
@keyframes slide { from { background-position: 100% 0; } to { background-position: -40% 0; } }
#busy .panel { display: none; }
#busy.block .panel { position: fixed; inset: 0; z-index: 79; display: flex; align-items: center;
                     justify-content: center; background: #0b188f1a; }
#busy.block .panel > div { background: #fff; border: 1px solid #0b188f26; border-radius: 5px;
                           padding: 16px 20px; min-width: 280px; }
#busy .panel .t { font-weight: 700; color: #0b188f; }
#busy .panel .d { font-size: 13px; color: #4a4a55; margin-top: 2px; }

/* sign in */
.signin { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
          min-height: calc(100vh - 50px); }
.signin .pitch { background: #0b188f; color: #f9faf9; padding: 60px 48px; display: flex;
                 flex-direction: column; justify-content: center; gap: 14px; }
.signin .pitch h2 { color: #fff; font-size: 28px; line-height: 1.2; font-weight: 800; max-width: 18ch; }
.signin .pitch p { color: #ebf7e8; max-width: 46ch; }
.signin .pitch .foot { margin-top: auto; font-size: 12px; color: #ebf7e8; opacity: .8; }
.signin .form { display: flex; align-items: center; justify-content: center; padding: 40px 24px; }
.signin .form > div { width: 340px; display: flex; flex-direction: column; gap: 14px; }
.signin form { display: flex; flex-direction: column; gap: 14px; }
.signin form .btn { align-self: flex-start; }

/* help */
/* help ------------------------------------------------------------------- */
/* an index beside the reference, not above it: the list stays put while the page scrolls */
.helppage { display: flex; gap: 24px; align-items: flex-start; flex-wrap: wrap; }
.helpside { flex: 0 1 220px; position: sticky; top: 20px; }
.helpmain { flex: 999 1 720px; min-width: 0; display: flex; flex-direction: column; gap: 24px; }
.helpmain > div > p { margin: 4px 0 0; max-width: 78ch; }
.helpnav { display: flex; flex-direction: column; align-items: flex-start; }
.helpnav .over { margin: 10px 0 4px; }
.helpnav button.link { padding: 3px 0; font-size: 14px; font-weight: 500; text-align: left; }
.secttl { margin: 0 0 10px; font-size: 22px; font-weight: 700; color: #0b188f; }
.shapecards { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
.shapecards .card-b { display: flex; flex-direction: column; gap: 6px; }
.shapecards .card-h h3 button.link { font-size: 15px; font-weight: 700; color: #020205; }
.formula { font-family: inherit; font-weight: 600; font-size: 15px; }
.shapecards p { margin: 0; color: #4a4a55; }

/* term, what it means, and what it is unless you say otherwise */
.deflist { margin: 0; padding: 4px 15px 15px; }
.defrow { display: grid; grid-template-columns: 180px minmax(0, 1fr); gap: 16px;
          padding: 10px 0; border-bottom: 1px solid #f2f2f2; }
.deflist.wide .defrow.has-default { grid-template-columns: 180px minmax(0, 1fr) 140px; }
.defrow[hidden] { display: none; }
.defrow:last-child { border-bottom: 0; }
.defrow dt { font-weight: 700; }
.defrow dt button.link { font-weight: 700; color: #020205; text-align: left; }
.defrow dt button.link:hover { color: #0b188f; }
.defrow dd { margin: 0; color: #4a4a55; max-width: 78ch; }
.defrow dd.def { text-align: right; font-size: 12px; color: #707070; font-weight: 500; }
@media (max-width: 700px) {
  .defrow, .deflist.wide .defrow.has-default { grid-template-columns: minmax(0, 1fr); gap: 2px; }
  .defrow dd.def { text-align: left; }
}
.helpbody p { margin-bottom: .6rem; }
.helplink { margin-top: .4rem; }

/* screens still emitting the pre-redesign markup */
.block { background: #fff; border: 1px solid #0b188f26; border-radius: 5px; padding: 0; }
.block > header { display: flex; align-items: center; gap: 12px; padding: 10px 15px;
                  background: #f4f5fa; border-bottom: 1px solid #0b188f26;
                  border-radius: 5px 5px 0 0; flex-wrap: wrap; }
.block > header h2 { margin: 0; font-size: 16px; line-height: 20px; font-weight: 700; color: #0b188f; }
.block > header .actions { margin-left: auto; }
.block > :not(header) { margin: 15px; }
.block > .tablewrap { margin: 0; }
button:not(.btn):not(.ib):not(.help):not(.cell):not(.link):not(.seg-chip):not(.seg button):not(.tabs button):not(.legend button):not(.scope):not(.topbar button):not(.pill):not(.mi):not(.mfoot button) {
  height: 34px; padding: 0 14px; border-radius: 0; font: inherit; font-size: 13px; font-weight: 700;
  text-transform: uppercase; letter-spacing: .03em; display: inline-flex; align-items: center;
  gap: 6px; cursor: pointer; background: #fff; color: #0b188f; border: 1px solid #b6badd;
}
button.primary { background: #0b188f; color: #fff; border-color: #0b188f; }
button.danger { background: #fff; color: #d20101; border-color: #f5c6cb; }
button.link { height: auto; padding: 0; border: 0; background: none; text-transform: none;
              font-weight: 500; letter-spacing: 0; color: #0b188f; cursor: pointer; }
.assume { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 8px 14px; }
.assume .k { font-size: 12px; color: #707070; display: block; }
.assume .v { font-weight: 600; }
.assume .v.ovr { background: #e2e3f2; padding: 0 4px; border-radius: 3px; }
.ovr { display: flex; gap: 6px; flex-wrap: wrap; }
span.kv { display: inline-flex; font-size: 12px; border: 1px solid #dbe3f1; border-radius: 3px;
          padding: 1px 6px; background: #f4f5fa; }

@media (max-width: 1100px) {
  .summit { grid-template-columns: minmax(0, 1fr); }
  .summit .headline { border-right: 0; border-bottom: 1px solid #dbe3f1; }
  .groups { grid-template-columns: minmax(0, 1fr); }
  .grp { border-right: 0; border-bottom: 1px solid #dbe3f1; }
  .charts { grid-template-columns: minmax(0, 1fr); }
  .signin { grid-template-columns: minmax(0, 1fr); }
  .signin .pitch { display: none; }
}
@media (max-width: 760px) {
  main { padding: 16px 12px 40px; }
  .topbar { height: auto; padding: 8px 12px; gap: 6px 12px; }
  .crumbs { order: 3; flex-basis: 100%; }
  .sparks { grid-template-columns: minmax(0, 1fr); }
}
'''

OUT.write_text(HEAD + TAIL, encoding="utf-8", newline="\n")
print("app.css rebuilt from the prototype:", OUT.stat().st_size, "bytes")
