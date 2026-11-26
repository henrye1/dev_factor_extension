"""Small numeric and text helpers shared by the engine modules."""
from __future__ import annotations

import math

import numpy as np

EPS = 1e-9          # the "nothing outstanding" test of the applied curves


def clean_dict(d: dict) -> dict:
    """A copy of ``d`` that JSON can hold: numpy scalars become Python, non-finite floats become None."""
    out = {}
    for k, v in d.items():
        if isinstance(v, (np.floating, float)):
            v = float(v)
            out[k] = v if math.isfinite(v) else None
        elif isinstance(v, np.integer):
            out[k] = int(v)
        elif isinstance(v, np.bool_):
            out[k] = bool(v)
        else:
            out[k] = v
    return out


def clean_list(a) -> list:
    """An array as a JSON list: text and integers as they are, non-finite floats as None."""
    arr = np.asarray(a)
    if arr.dtype.kind in "US":
        return arr.tolist()
    if arr.dtype.kind in "iu":
        return arr.astype(int).tolist()
    arr = arr.astype(float)
    return [x if math.isfinite(x) else None for x in arr.tolist()]
