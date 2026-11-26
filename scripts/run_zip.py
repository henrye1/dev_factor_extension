"""Run the model on one debug zip from the command line, with no web app or database.

    python scripts/run_zip.py "debug (11).zip"
    python scripts/run_zip.py "debug (11).zip" --shape exp --years 5 --report 2025-12

Prints the report month, the vintages used, the status and checks, the original LGD and the
LGD under each tail shape, then writes the values workbook next to the zip.

The options are the ten settings on the workbook's Control sheet; --help lists them.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from pydantic import ValidationError

from hazard_ext.engine.core import SHAPE_LABELS, SHAPES, EngineError, compute
from hazard_ext.engine.params import DEFAULTS, Params
from hazard_ext.engine.parse import ParseError, parse_zip
from hazard_ext.export.values_xlsx import build_values_workbook


def arguments(argv: list[str] | None = None) -> argparse.Namespace:
    d = DEFAULTS
    ap = argparse.ArgumentParser(prog="run_zip.py", description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("zip", type=Path, help="the debug zip holding runoff_triangle.csv and debug.json")
    ap.add_argument("--event-type", default=None, metavar="NAME",
                    help="EventType in the run-off data (default: the first one)")
    ap.add_argument("--shape", choices=SHAPES, default=d["shape"],
                    help=f"tail shape: exp, logn or ll (default: {d['shape']})")
    ap.add_argument("--rate", type=float, default=None, metavar="R",
                    help="discount rate p.a. (default: InterestRate in debug.json)")
    ap.add_argument("--years", type=int, default=None, metavar="N",
                    help="keep vintages from the last N years before the report date (default: all vintages)")
    ap.add_argument("--report", default=None, metavar="YYYY-MM",
                    help="report month (default: the last month in the data)")
    ap.add_argument("--min-exposure", type=float, default=d["min_exposure"], metavar="R",
                    help=f"credibility cut in Rand (default: {d['min_exposure']:,.0f})")
    ap.add_argument("--window", type=int, default=d["window"], metavar="W",
                    help=f"anchor window in months (default: {d['window']})")
    ap.add_argument("--fit-start", type=int, default=d["fit_start"], metavar="B",
                    help=f"first month of TermStep 1 used to fit (default: {d['fit_start']})")
    ap.add_argument("--max-bucket", type=int, default=d["max_bucket"], metavar="B",
                    help=f"extension horizon (default: {d['max_bucket']})")
    ap.add_argument("--target", type=int, default=d["target_ts"], metavar="TS",
                    help=f"target TermStep (default: {d['target_ts']})")
    ap.add_argument("--out", type=Path, default=None, metavar="FILE",
                    help="where to write the values workbook (default: next to the zip)")
    ap.add_argument("--no-workbook", action="store_true", help="print the figures only")
    return ap.parse_args(argv)


def report(res, params: Params) -> None:
    cfg = res.config
    kept, total = cfg["cohorts_included"], cfg["cohorts_total"]
    print(f"Category        {cfg['category'] or '(none)'}   EventType {cfg['event_type']}")
    print(f"Report month    {cfg['report_month']}   (last month in the data {cfg['report_month_data']})")
    print(f"Vintages        {kept} of {total}, {cfg['vintage_first']} to {cfg['vintage_last']}, "
          f"{cfg['exposure_share']:.1%} of the balance at default")
    print(f"Discount rate   {cfg['rate']:.4%} p.a. (from {cfg['rate_from']})")
    print(f"TermSteps       {cfg['n_obs']} observed, target {cfg['target_ts']}, horizon {cfg['max_bucket']}")
    print(f"Fit             {cfg['fit_points']} months, {cfg['fit_start']} to {cfg['ref_cred']}")
    print()
    print(f"Status          {cfg['status']}")
    for c in res.checks:
        print(f"  {c['status']:<4}  {c['check']}: {c['detail']}")
    print()
    avg = res.averages
    print(f"Original LGD    {avg['lgd_orig']:.10f}")
    for key in SHAPES:
        mark = " <- selected" if key == params.shape else ""
        print(f"  {SHAPE_LABELS[key]:<14}{avg['lgd_' + key]:.10f}{mark}")
    print(f"Change          {avg['change']:+.10f}  ({avg['change'] * 10_000:+.1f} bp)")
    print(f"LGD at target   {res.lgd_ts['lgd_final'][-1]:.10f}  (TermStep {cfg['target_ts']})")


def main(argv: list[str] | None = None) -> int:
    args = arguments(argv)
    try:
        params = Params(event_type=args.event_type, rate=args.rate, vintage_years=args.years,
                        report_date=args.report, min_exposure=args.min_exposure, window=args.window,
                        fit_start=args.fit_start, max_bucket=args.max_bucket, target_ts=args.target,
                        shape=args.shape)
    except ValidationError as exc:
        print("\n".join(f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors()), file=sys.stderr)
        return 2
    try:
        data = parse_zip(str(args.zip))
        res = compute(data, params)
    except (ParseError, EngineError, FileNotFoundError) as exc:
        print(f"{args.zip.name}: {exc}", file=sys.stderr)
        return 1

    print(f"{args.zip.name}\n")
    report(res, params)
    if not args.no_workbook:
        out = args.out or args.zip.with_name(args.zip.stem + f" - {params.shape}.xlsx")
        out.write_bytes(build_values_workbook(res, args.zip.stem, "Command line", out.name))
        print(f"\nWrote {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
