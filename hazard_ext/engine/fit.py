"""Fit of the three tail shapes to TermStep 1: the workbook's LM_FIT, line for line.

    minimise  Σ_b  w_b · (c · s(b; θ) − R_b)²,   w_b = b ÷ mean(b),

over the months b of TermStep 1 from FitStart to its last credible bucket with RecoveryPct > 0.
The level c is solved in closed form at every trial point, c = Σ w r s ÷ Σ w s², so the search
is over the shape parameters only, and the fit quality is A²/B with A = Σ w r s, B = Σ w s².

Parameters are searched on a transformed scale inside fixed bounds, so nothing can overflow:
    exponential   ln λ ∈ [ln 0.0001, ln 2]
    log-normal    μ ∈ [−5, 15],          ln σ ∈ [ln 0.05, ln 8]
    log-logistic  ln α ∈ [0, ln 3000],   ln β ∈ [0, ln 20]
A coarse grid picks the start (61 points, or 21 × 21), then 60 Levenberg–Marquardt steps with a
forward-difference Jacobian. A parameter that ends on a bound is reported as not identified.
"""
from __future__ import annotations

import math

import numpy as np

BOX = {"exp": [(math.log(1e-4), math.log(2.0))],
       "logn": [(-5.0, 15.0), (math.log(0.05), math.log(8.0))],
       "ll": [(0.0, math.log(3000.0)), (0.0, math.log(20.0))]}
G1, G2, ITER = 61, 21, 60


def shape_values(shape: str, b: np.ndarray, t1: float, t2: float = 0.0) -> np.ndarray:
    """s(b) on the transformed parameters (t1, t2)."""
    b = np.asarray(b, dtype=float)
    with np.errstate(over="ignore", under="ignore"):
        if shape == "exp":
            return np.exp(-math.exp(t1) * b)
        if shape == "logn":
            z = np.log(b) - t1
            return np.exp(-(z * z) / (2.0 * math.exp(2.0 * t2))) / b
        x = b / math.exp(t1)
        be = math.exp(t2)
        return x ** (be - 1.0) / (1.0 + x ** be) ** 2


def natural(shape: str, theta) -> tuple[float, float]:
    """(λ, 0), (μ, σ) or (α, β) from the transformed parameters."""
    if shape == "exp":
        return math.exp(theta[0]), 0.0
    if shape == "logn":
        return float(theta[0]), math.exp(theta[1])
    return math.exp(theta[0]), math.exp(theta[1])


def _sums(shape, b, r, w, t1, t2):
    s = shape_values(shape, b, t1, t2)
    return float((w * r * s).sum()), float((w * s * s).sum()), s


def _score(shape, b, r, w, t1, t2) -> float:
    a, bs, _ = _sums(shape, b, r, w, t1, t2)
    return a * a / bs if bs > 0 else 0.0


def _start(shape, b, r, w) -> list[float]:
    box = BOX[shape]
    if len(box) == 1:
        grid = [box[0][0] + (box[0][1] - box[0][0]) * i / (G1 - 1) for i in range(G1)]
        scores = [_score(shape, b, r, w, p, 0.0) for p in grid]
        return [grid[int(np.argmax(scores))], 0.0]
    best, out = -1.0, [0.0, 0.0]
    for i in range(G2):                                   # rows: second parameter
        q = box[1][0] + (box[1][1] - box[1][0]) * i / (G2 - 1)
        for j in range(G2):                               # columns: first parameter
            p = box[0][0] + (box[0][1] - box[0][0]) * j / (G2 - 1)
            sc = _score(shape, b, r, w, p, q)
            if sc > best:
                best, out = sc, [p, q]
    return out


def fit_shape(shape: str, b, r, w) -> dict:
    """Fit one shape. Returns theta (transformed), the natural parameters, WSSE, points and the
    names of any parameter that ended on its bound."""
    b, r, w = (np.asarray(x, dtype=float) for x in (b, r, w))
    box = BOX[shape]
    k = len(box)                                          # 1 parameter for the exponential, else 2
    th = _start(shape, b, r, w)                           # always two entries; the second is unused when k = 1
    lam = 1e-3
    for _ in range(ITER):
        a0, b0, s0 = _sums(shape, b, r, w, th[0], th[1])
        c0, q0 = (a0 / b0, a0 * a0 / b0) if b0 != 0 else (0.0, 0.0)
        e0 = c0 * s0 - r                                  # residual
        h = [1e-6 * (abs(th[p]) + 1e-3) for p in range(k)]
        ds = []                                           # change in fitted value per parameter
        for p in range(k):
            tp = list(th)
            tp[p] += h[p]
            a1, b1, s1 = _sums(shape, b, r, w, tp[0], tp[1])
            ds.append((a1 / b1 if b1 != 0 else 0.0) * s1 - c0 * s0)
        j11 = float((w * ds[0] * ds[0]).sum()) / (h[0] * h[0])
        g1 = float((w * ds[0] * e0).sum()) / h[0]
        if k == 1:
            d = [-g1 / (j11 * (1 + lam)) if j11 > 0 else 0.0]
        else:
            j22 = float((w * ds[1] * ds[1]).sum()) / (h[1] * h[1])
            j12 = float((w * ds[0] * ds[1]).sum()) / (h[0] * h[1])
            g2 = float((w * ds[1] * e0).sum()) / h[1]
            a11, a22 = j11 * (1 + lam), j22 * (1 + lam)
            det = a11 * a22 - j12 * j12
            d = [(-g1 * a22 + g2 * j12) / det, (-g2 * a11 + g1 * j12) / det] if det > 0 else [0.0, 0.0]
            # a parameter on its bound whose step points outward is held; the other takes a 1-D step
            out1 = (th[0] <= box[0][0] and d[0] < 0) or (th[0] >= box[0][1] and d[0] > 0)
            out2 = (th[1] <= box[1][0] and d[1] < 0) or (th[1] >= box[1][1] and d[1] > 0)
            if out1 and out2:
                d = [0.0, 0.0]
            elif out1:
                d = [0.0, -g2 / a22 if a22 != 0 else 0.0]
            elif out2:
                d = [-g1 / a11 if a11 != 0 else 0.0, 0.0]
        trial = list(th)
        for p in range(k):
            trial[p] = min(max(th[p] + d[p], box[p][0]), box[p][1])
        if _score(shape, b, r, w, trial[0], trial[1]) > q0:
            th, lam = trial, max(lam / 10, 1e-15)
        else:
            lam = min(lam * 10, 1e15)
    p1, p2 = natural(shape, th)
    return {"theta": th, "p1": p1, "p2": p2, "points": int(b.size),
            "wsse": float((w * r * r).sum()) - _score(shape, b, r, w, th[0], th[1]),
            "on_bound": _on_bound(shape, p1, p2)}


def _on_bound(shape: str, p1: float, p2: float) -> list[str]:
    """Parameters at the edge of their search range, tested as the workbook's BoundNote does."""
    def at(x, *edges):
        return any(abs(x - e) < 1e-9 for e in edges)
    if shape == "exp":
        return ["λ"] if at(math.log(p1), math.log(1e-4), math.log(2.0)) else []
    if shape == "logn":
        return (["μ"] if at(p1, -5.0, 15.0) else []) + (["σ"] if at(p2, 0.05, 8.0) else [])
    return (["α"] if at(p1, 1.0, 3000.0) else []) + (["β"] if at(p2, 1.0, 20.0) else [])
