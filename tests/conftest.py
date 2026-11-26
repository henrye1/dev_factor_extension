from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest

from hazard_ext.engine.parse import parse_zip

ROOT = Path(__file__).resolve().parents[1]
GOLDEN = ROOT / "tests" / "golden"


def workbook_golden() -> dict:
    """Figures from the V1 slim workbook (see the file's "source")."""
    return json.loads((GOLDEN / "workbook_v1.json").read_text())


def zip_path(name: str) -> Path:
    return ROOT / f"debug ({name}).zip"


_zip_cache: dict = {}


def load_zip(name: str):
    if name not in _zip_cache:
        _zip_cache[name] = parse_zip(str(zip_path(name)))
    return _zip_cache[name]


def test_curves() -> dict[str, np.ndarray]:
    """Two made-up applied curves (face basis, t = 1..400) for the applied-curve tests."""
    t = np.arange(1, 401, dtype=float)
    return {"44": 0.02 * np.exp(-0.03 * t), "11": 0.004 * np.exp(-0.01 * t)}


def test_curves_csv() -> str:
    curves = test_curves()
    labels = sorted(curves)
    lines = [",".join(["t", *labels])]
    lines += [",".join([str(i + 1), *(repr(float(curves[k][i])) for k in labels)]) for i in range(400)]
    return "\n".join(lines) + "\n"


test_curves.__test__ = False          # helpers, not tests
test_curves_csv.__test__ = False


@pytest.fixture(scope="session")
def small_zip_path() -> Path:
    return zip_path("44")


@pytest.fixture(scope="session")
def zip44():
    return load_zip("44")


@pytest.fixture(scope="session")
def zip11():
    return load_zip("11")
