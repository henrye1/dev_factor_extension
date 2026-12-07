"""LGD tail extension: the slim workbook in numpy, one step per sheet.

    report date and vintages   (Config: ReportMonth, StartMonth, Coh_Keep)   -> _vintages
    observed triangles         (Obs_E, Obs_R)                                 -> _triangles
    credibility and window     (Results C:F)                                  -> _credibility
    fit of the three shapes    (Fit, LM_FIT)                                  -> _fit
    level and extended LGD     (Shapes, Results G:S)                          -> _results
    LGD to the Target          (LGD_Target C:H)                               -> _lgd_to_target
    hand-over fix              (LGD_Target I:S, ISOTONIC_UP)                  -> _handover, isotonic_up
    checks                     (Control: Checks, Model status)                -> _checks

TermStep ts and bucket b are 1-based; arrays carry an unused index 0 so that a[ts] is TermStep ts.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np

from ._util import clean_dict, clean_list
from .fit import fit_shape, shape_values
from .params import Params
from .parse import ParseError, RecoveryData, index_month, month_index, month_text, structure_problem

SHAPES = ("exp", "logn", "ll")
SHAPE_LABELS = {"exp": "Exponential", "logn": "Log-normal", "ll": "Log-logistic"}
SHAPE_FORMULAS = {"exp": "s(b) = e^(−λb)",
                  "logn": "s(b) = (1/b) · exp(−(ln b − μ)² / (2σ²))",
                  "ll": "s(b) = (b/α)^(β−1) / (1 + (b/α)^β)²"}


class EngineError(ValueError):
    """The parameters cannot be applied to this dataset."""


@dataclass
class ExtensionResult:
    params: dict
    config: dict                 # derived values (the workbook's Config sheet)
    n: int                       # TermSteps with an LGD (nObs)
    R: np.ndarray                # observed RecoveryPct (n+1, n+1)
    E: np.ndarray                # observed exposure     (n+1, n+1)
    shapes: np.ndarray           # (3, width+1) s(b) per shape
    levels: np.ndarray           # (3, n+1) level per shape and TermStep
    base_curve: np.ndarray       # (width+1,) TermStep 1 cash curve c(b), selected shape
    fit: dict                    # TermStep 1 points: b, r, weight
    results: dict                # column -> array over ts 1..n
    averages: dict
    lgd_ts: dict                 # column -> array over ts 1..target
    checks: list[dict]           # {"check", "status": PASS|WARN|FAIL, "detail"}
    warnings: list[str] = field(default_factory=list)

    @property
    def width(self) -> int:
        return self.shapes.shape[1] - 1

    def to_json(self) -> dict:
        return {
            "params": self.params,
            "config": clean_dict(self.config),
            "n": self.n,
            "averages": clean_dict(self.averages),
            "results": {k: clean_list(v) for k, v in self.results.items()},
            "lgd_ts": {k: clean_list(v) for k, v in self.lgd_ts.items()},
            "fit": {k: clean_list(v) for k, v in self.fit.items()},
            "checks": self.checks,
            "warnings": list(self.warnings),
        }

    def extended_row(self, k: int, ts: int) -> np.ndarray:
        """RecoveryPct of TermStep ts by bucket 0..width under shape k: observed to the last
        credible bucket, level × s(b) to MaxBucket, 0 beyond."""
        mb, c = int(self.config["max_bucket"]), int(self.results["last_cred"][ts - 1])
        out = np.zeros(self.width + 1)
        b = np.arange(self.width + 1)
        tail = (b > c) & (b <= mb)
        out[tail] = self.levels[k, ts] * self.shapes[k, tail]
        hi = min(c, self.n)
        out[ts:hi + 1] = self.R[ts, ts:hi + 1]
        return out

    def curve(self, ts: int) -> dict:
        """Observed and extended RecoveryPct along one TermStep row, for charting."""
        if not 1 <= ts <= self.n:
            raise EngineError(f"TermStep {ts} is not observed (1..{self.n})")
        mb = int(self.config["max_bucket"])
        b = np.arange(ts, mb + 1)
        observed = np.full(b.shape, np.nan)
        hi = min(self.n, mb)
        if hi >= ts:
            row = self.R[ts, ts:hi + 1].astype(float)
            row[self.E[ts, ts:hi + 1] <= 0] = np.nan          # a bucket with no exposure was not observed
            observed[:hi - ts + 1] = row
        out = {"ts": ts, "bucket": b.tolist(), "observed": clean_list(observed),
               "last_cred": int(self.results["last_cred"][ts - 1]),
               "last_obs": int(self.results["last_obs"][ts - 1])}
        for k, key in enumerate(SHAPES):
            out[key] = clean_list(self.extended_row(k, ts)[ts:mb + 1])
        return out


# ============================================================================ entry point
def compute(data: RecoveryData, p: Params) -> ExtensionResult:
    """Run the model for one dataset under one parameter set."""
    try:
        block = data.block(p.event_type)
    except ParseError as exc:
        raise EngineError(str(exc)) from None
    problem = structure_problem(block)
    if problem:
        raise EngineError(f"The run-off data cannot be used: {problem}")
    rate = p.rate if p.rate is not None else data.rate_in_file
    if rate is None:
        raise EngineError("debug.json has no InterestRate; enter the discount rate")
    v = (1.0 + rate) ** (-1.0 / 12.0)

    vint = _vintages(block, p)
    R, E, n = _triangles(block, vint["keep"])
    if n < 1:
        raise EngineError("The vintages kept have no month after default yet; widen the vintage window")
    cred = _credibility(R, E, n, p)
    fit, fits = _fit(R, cred["last_cred"][1], n, p)
    width = max(p.max_bucket, p.target_ts, n)
    b = np.arange(width + 1, dtype=float)
    vb = v ** b
    shapes = np.zeros((3, width + 1))
    for k, key in enumerate(SHAPES):
        shapes[k, 1:] = shape_values(key, b[1:], *fits[key]["theta"])
    results, levels, averages = _results(R, E, n, cred, shapes, vb, v, p)
    sel = SHAPES.index(p.shape)
    lgd_ts, base, bf_target = _lgd_to_target(R, n, cred["last_cred"][1], levels[sel, 1], shapes[sel], vb, v,
                                             results["lgd_selected"], p)
    fix = _handover(lgd_ts, results["exposure"], n, p)
    averages["lgd_final"] = fix["avg_fix"]                    # the headline: Final LGD (AvgFix)
    averages["change"] = fix["avg_fix"] - averages["lgd_orig"]

    lam = fits["exp"]["p1"]
    mu, sig = fits["logn"]["p1"], fits["logn"]["p2"]
    alpha, beta = fits["ll"]["p1"], fits["ll"]["p2"]
    on_bound = fits["exp"]["on_bound"] + fits["logn"]["on_bound"] + fits["ll"]["on_bound"]
    keep = vint.pop("keep")
    config = {
        "event_type": p.event_type or data.event_types[0], "category": data.category, "rows": int(block.obs[keep].sum()),
        "rate": rate, "rate_from": "scenario" if p.rate is not None else "debug.json", "v": v,
        **vint,
        "n_obs": n, "min_exposure": p.min_exposure, "max_bucket": p.max_bucket, "target_ts": p.target_ts,
        "ref_cred": int(cred["last_cred"][1]), "fit_start": p.fit_start, "fit_points": int(fit["b"].size),
        "lam": lam, "mu": mu, "sigma": sig, "alpha": alpha, "beta": beta,
        "wsse_exp": fits["exp"]["wsse"], "wsse_logn": fits["logn"]["wsse"], "wsse_ll": fits["ll"]["wsse"],
        "half_life": math.log(2.0) / lam, "logn_peak": math.exp(mu - sig * sig),
        "ll_peak": alpha * ((beta - 1) / (beta + 1)) ** (1 / beta) if beta > 1 else 0.0,
        "on_bound": " ".join(on_bound), "shape": p.shape, "shape_label": SHAPE_LABELS[p.shape],
        "level_ts1_selected": float(levels[sel, 1]), "balance_factor_target": bf_target,
        "own_n": fix["own_n"], "lgd_ts1_final": float(lgd_ts["lgd_final"][0]), "fix_falls": fix["falls"],
    }
    checks = _checks(config)
    config["status"] = "READY" if all(c["status"] == "PASS" for c in checks) else "ATTENTION"
    return ExtensionResult(params=p.model_dump(), config=config, n=n, R=R, E=E, shapes=shapes, levels=levels,
                           base_curve=base, fit=fit, results=results, averages=averages, lgd_ts=lgd_ts,
                           checks=checks, warnings=[c["detail"] for c in checks if c["status"] != "PASS"])


# ============================================================================ steps
def _vintages(block, p: Params) -> dict:
    """Report month (typed, or the last month in the data) and the vintages kept: with N years,
    vintages from the report month less N years plus one month."""
    months = block.months
    first, last = int(months.min()), int(months.max())
    data_end = index_month(int(max(month_index(int(m)) + int(k) for m, k in zip(months, block.last))))
    report = data_end if p.report_date is None else int(p.report_date[:4]) * 100 + int(p.report_date[5:7])
    keep = np.ones(len(months), dtype=bool)
    start = None
    if p.vintage_years:
        start = index_month(month_index(report) - 12 * p.vintage_years + 1)
        if start > last:
            raise EngineError(f"The vintage window starts in {month_text(start)}, after the newest vintage "
                              f"{month_text(last)}; no vintages remain")
        keep = months >= start
    at_default = block.X[:, 0]
    return {"keep": keep, "report_month": month_text(report), "report_month_data": month_text(data_end),
            "vintage_filter": bool(start is not None and start > first),
            "vintage_start": month_text(start) if start is not None and start > first else None,
            "vintage_first": month_text(first), "vintage_last": month_text(last),
            "cohorts_included": int(keep.sum()), "cohorts_total": int(len(months)),
            "exposure_share": float(at_default[keep].sum() / at_default.sum()) if at_default.sum() > 0 else 0.0}


def _triangles(block, keep) -> tuple[np.ndarray, np.ndarray, int]:
    """Obs_E and Obs_R from the kept vintages. A vintage counts in bucket b while it is still
    observed (last ≥ b): E(ts, b) = Σ balance at ts−1, cash(b) = Σ (balance at b−1 − balance at b),
    R(ts, b) = cash(b) ÷ E(ts, b)."""
    last = block.last[keep]
    n = int(last.max())                                       # nObs: the last bucket any kept vintage reaches
    X = np.zeros((int(keep.sum()), n + 1))                    # balance at bucket 0..n (0 after a vintage ends)
    X[:, :min(n + 1, block.X.shape[1])] = block.X[keep, :n + 1]
    alive = last[:, None] >= np.arange(n + 1)[None, :]        # alive[c, b]: vintage c observed at bucket b
    cash = np.zeros(n + 1)
    cash[1:] = ((X[:, :-1] - X[:, 1:]) * alive[:, 1:]).sum(axis=0)
    E = np.zeros((n + 1, n + 1))
    E[1:, :] = X[:, :n].T @ alive                             # E[ts, b] = Σ balance at ts−1 over vintages alive at b
    E = np.triu(E)                                            # nothing where b < ts
    E[:, 0] = 0.0
    with np.errstate(divide="ignore", invalid="ignore"):
        R = np.where(E > 0, cash[None, :] / E, 0.0)
    return R, E, n


def _credibility(R, E, n, p: Params) -> dict:
    """Last observed and last credible bucket of each TermStep, and the anchor window start."""
    ts = np.arange(n + 1)
    row = np.arange(n + 1)[None, :] >= ts[:, None]           # the buckets b ≥ ts of each row
    last_obs = ts - 1 + ((E > 0) & row).sum(axis=1)
    n_cred = ((E >= p.min_exposure) & row).sum(axis=1)
    last_cred = np.where(n_cred > 0, ts - 1 + n_cred, last_obs)
    win_start = np.maximum(ts, last_cred - p.window + 1)
    return {"last_obs": last_obs, "last_cred": last_cred, "win_start": win_start}


def _fit(R, ref_cred: int, n: int, p: Params):
    """TermStep 1 points from FitStart to its last credible bucket with RecoveryPct > 0, weights b ÷ mean b."""
    b = np.arange(1, n + 1)
    r = R[1, 1:]
    inside = (b >= p.fit_start) & (b <= ref_cred) & (r > 0)
    if inside.sum() < 3:
        raise EngineError(f"Only {int(inside.sum())} month(s) of TermStep 1 to fit between FitStart {p.fit_start} "
                          f"and its last credible bucket {ref_cred}; lower FitStart or the credibility cut")
    fb, fr = b[inside].astype(float), r[inside]
    w = fb / fb.mean()
    return {"b": fb, "r": fr, "weight": w}, {key: fit_shape(key, fb, fr, w) for key in SHAPES}


def _results(R, E, n, cred, shapes, vb, v, p: Params):
    """The Results sheet: observed PV, original LGD, level and extended LGD per shape."""
    ts = np.arange(n + 1)
    b = np.arange(n + 1)
    C, D = cred["last_cred"], cred["win_start"]
    disc = v ** (ts - 1.0)
    upto_c = b[None, :] <= C[:, None]
    obs_pv = (R * vb[None, :n + 1] * upto_c).sum(axis=1) / disc
    unfloored = 1.0 - (R * vb[None, :n + 1]).sum(axis=1) / disc
    in_win = (b[None, :] >= D[:, None]) & upto_c
    win_sum = (R * in_win).sum(axis=1)
    mb = p.max_bucket
    levels = np.zeros((3, n + 1))
    lgd = np.zeros((3, n + 1))
    for k in range(3):
        sv = np.cumsum(shapes[k] * vb * (np.arange(len(vb)) <= mb))       # Σ s·v^b to b, within MaxBucket
        den = (shapes[k, :n + 1][None, :] * in_win).sum(axis=1)
        levels[k] = np.divide(win_sum, den, out=np.zeros(n + 1), where=den != 0)    # 0 when the window is empty
        tail = np.where(C < mb, sv[mb] - sv[np.minimum(C, mb)], 0.0)
        lgd[k] = 1.0 - obs_pv - levels[k] * tail / disc
    s_ = slice(1, n + 1)
    orig = np.maximum.accumulate(unfloored[s_])
    sel = lgd[SHAPES.index(p.shape), s_]
    results = {
        "ts": ts[s_], "exposure": np.diagonal(E)[s_], "last_obs": cred["last_obs"][s_], "last_cred": C[s_],
        "win_start": D[s_], "obs_pv": obs_pv[s_], "lgd_orig_unfloored": unfloored[s_], "lgd_orig": orig,
        "win_sum": win_sum[s_], "level_exp": levels[0, s_], "level_logn": levels[1, s_], "level_ll": levels[2, s_],
        "lgd_exp": lgd[0, s_], "lgd_logn": lgd[1, s_], "lgd_ll": lgd[2, s_], "lgd_selected": sel,
        "change": sel - orig, "months_added": np.maximum(0, mb - C[s_]),
    }
    w = results["exposure"]
    total = float(w.sum())
    averages = {"exposure_total": total,
                **{k: float((w * results[k]).sum() / total) for k in ("lgd_orig", "lgd_exp", "lgd_logn", "lgd_ll", "lgd_selected")}}
    return results, levels, averages


def _lgd_to_target(R, n, ref_cred, level1, shape, vb, v, own_lgd, p: Params):
    """LGD for TermStep 1..Target: the row's own LGD while it is observed, beyond that TermStep 1's
    cash curve c(b) rolled forward: LGD(ts) = 1 − Σ_{b≥ts} c(b) v^b ÷ v^(ts−1) ÷ (1 − Σ_{b<ts} c(b))."""
    c = level1 * shape                                        # fitted tail ...
    c[:ref_cred + 1] = 0.0
    hi = min(ref_cred, n)
    c[1:hi + 1] = R[1, 1:hi + 1]                              # ... observed up to the last credible bucket
    c[p.max_bucket + 1:] = 0.0                                # nothing beyond MaxBucket
    cum_c, cum_cv = np.cumsum(c), np.cumsum(c * vb)
    T = np.arange(1, p.target_ts + 1)
    bf = 1.0 - cum_c[T - 1]
    with np.errstate(divide="ignore", invalid="ignore"):
        derived = np.where(bf > 0, 1.0 - (cum_cv[p.max_bucket] - cum_cv[T - 1]) / v ** (T - 1.0) / bf, np.nan)
    own = np.full(len(T), np.nan)
    m = min(n, p.target_ts)
    own[:m] = own_lgd[:m]
    is_own = np.isfinite(own)
    lgd_ts = {"ts": T, "balance_factor": bf, "lgd_own": own, "lgd_derived": derived,
              "lgd_before_fix": np.where(is_own, own, derived), "source": np.where(is_own, "Own row", "Derived"),
              "own_less_derived": own - derived}
    return lgd_ts, c, float(bf[-1])


def _handover(L: dict, exposure, n: int, p: Params) -> dict:
    """The hand-over fix (LGD_Target I:S). Adds its columns to ``L`` and returns the summary figures.

    Each own row is blended with the derived LGD, w × own + (1 − w) × derived, where w is the lower of
      credibility weight  min(1, √(E(ts) ÷ (cred_pct × E(1))))   (0 when the row has no exposure)
      ramp weight         min(1, (OwnN − ts) ÷ ramp), and 0 from the last own row OwnN onwards,
    so thin rows and the rows just before the hand-over lean on TermStep 1's curve. The blend is then
    made non-decreasing by an isotonic fit weighted by exposure, with the derived rows held in place
    (weight 1e30), which removes the jumps and dips where the own rows hand over to the derived rows.
    """
    T = len(L["ts"])
    m = min(n, T)                                             # own rows within the Target (OwnN)
    own, derived, before = L["lgd_own"], L["lgd_derived"], L["lgd_before_fix"]
    is_own = np.arange(T) < m
    expo = np.full(T, np.nan)
    expo[:m] = exposure[:m]
    e1 = float(exposure[0])
    with np.errstate(divide="ignore", invalid="ignore"):
        cred = np.where(is_own & (expo > 0), np.minimum(1.0, np.sqrt(expo / (p.cred_pct * e1))), 0.0)
    ts = np.arange(1, T + 1)
    ramp = np.where(ts >= m, 0.0, np.minimum(1.0, (m - ts) / p.ramp))
    w = np.minimum(cred, ramp)
    both = np.isfinite(own) & np.isfinite(derived)
    blended = np.where(both, w * own + (1.0 - w) * derived, before)
    iso_w = np.where(is_own, np.maximum(np.nan_to_num(expo), 1e-6), 1e30)
    final = np.full(T, np.nan)
    ok = np.isfinite(blended)                                 # derived rows are blank once TermStep 1's curve is exhausted
    final[ok] = isotonic_up(blended[ok], iso_w[ok])
    step_before = np.concatenate([[np.nan], np.diff(before)]) * 1e4
    step_after = np.concatenate([[np.nan], np.diff(final)]) * 1e4
    never_falls = np.where(np.isfinite(step_after), np.where(step_after >= -1e-6, "Yes", "NO"), "")
    L.update({"exposure": expo, "cred_weight": cred, "ramp_weight": ramp, "blend_weight": w,
              "lgd_blended": blended, "iso_weight": iso_w, "lgd_final": final,
              "iso_adjust_bp": (final - blended) * 1e4, "step_before_bp": step_before,
              "step_after_bp": step_after, "never_falls": never_falls})
    e_own = expo[:m]
    avg_fix = float((e_own * final[:m]).sum() / e_own.sum()) if e_own.sum() > 0 else float("nan")
    return {"own_n": m, "avg_fix": avg_fix, "falls": int((never_falls == "NO").sum())}


def isotonic_up(y, w) -> np.ndarray:
    """Weighted isotonic (non-decreasing) regression by pooling adjacent violators: the workbook's
    ISOTONIC_UP, step for step. Points join a stack of blocks one at a time; each new block is
    merged with the fewest blocks before it needed for its mean to be at least the mean of the
    block below. Every point takes the weighted mean of its block."""
    y = np.asarray(y, dtype=float)
    w = np.asarray(w, dtype=float)
    blocks = [[-1e300, 1.0, 0]]                               # Σ w·y, Σ w, points; the first row is a floor
    for yi, wi in zip(y, w):
        blocks.append([wi * yi, wi, 1])
        sy = sw = 0.0
        sc = 0
        for k in range(len(blocks) - 1, 0, -1):              # suffixes of 1, 2, ... blocks
            sy, sw, sc = sy + blocks[k][0], sw + blocks[k][1], sc + blocks[k][2]
            below = blocks[k - 1]
            if sy / sw >= below[0] / below[1]:
                del blocks[k:]
                blocks.append([sy, sw, sc])
                break
    out = np.empty(len(y))
    i = 0
    for sy, sw, sc in blocks[1:]:
        out[i:i + sc] = sy / sw
        i += sc
    return out


def _checks(cfg: dict) -> list[dict]:
    """The dashboard checks that can flag a completed run. The others on the dashboard (data loaded,
    run-off structure, report date, vintage window, horizon and target) stop the run with an
    EngineError or a parameter error instead, so a result that exists has passed them."""
    fit_pts, bound, bf = cfg["fit_points"], cfg["on_bound"], cfg["balance_factor_target"]
    return [
        {"check": "Fit window", "status": "PASS" if fit_pts >= 5 else "WARN",
         "detail": f"{fit_pts} months" if fit_pts >= 5 else
                   f"Only {fit_pts} months to fit; lower the fit start or the credibility cut"},
        {"check": "Parameters identified", "status": "WARN" if bound else "PASS",
         "detail": f"At the edge of the search range, not identified by the data: {bound}" if bound else
                   "All parameters inside their search range"},
        {"check": "Balance factor at target", "status": "PASS" if bf > 0 else "FAIL",
         "detail": f"{bf:.6f}" if bf > 0 else "TermStep 1's curve recovers its whole balance before the target"},
    ]


def curve_parameters(res: ExtensionResult, ts: int = 1) -> list[dict]:
    """The parameters behind each tail shape, for showing next to the curves."""
    cfg = res.config
    i = max(1, min(res.n, int(ts)))
    params = {"exp": [("λ", cfg["lam"])], "logn": [("μ", cfg["mu"]), ("σ", cfg["sigma"])],
              "ll": [("α", cfg["alpha"]), ("β", cfg["beta"])]}
    derived = {"exp": {"half_life": cfg["half_life"]}, "logn": {"peak_month": cfg["logn_peak"]},
               "ll": {"peak_month": cfg["ll_peak"]}}
    out = []
    for k, key in enumerate(SHAPES):
        out.append({
            "shape": key, "label": SHAPE_LABELS[key], "formula": SHAPE_FORMULAS[key], "selected": key == cfg["shape"],
            "params": [{"name": name, "value": float(value)} for name, value in params[key]],
            "derived": derived[key], "wsse": cfg[f"wsse_{key}"],
            "level_ts": float(res.levels[k, i]), "level_ts1": float(res.levels[k, 1]),
            "fit_window": {"from": cfg["fit_start"], "to": cfg["ref_cred"], "points": cfg["fit_points"]},
        })
    return out
