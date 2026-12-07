"""Runs scenarios against datasets and stores the results."""
from __future__ import annotations

import logging
import threading
from collections import OrderedDict

from sqlalchemy import select, update
from sqlalchemy.orm import Session

import numpy as np

from ..engine.applied import to_face
from ..engine.core import EngineError, ExtensionResult, compute
from ..engine.params import Params, load_params, merge_params
from ..engine.parse import ParseError, RecoveryData
from ..export.tables import vintage_note
from .models import ClientCurve, Dataset, Result, Scenario, ScenarioOverride, User, utcnow
from .storage import BlobStore, StorageError


log = logging.getLogger("hazard_ext")


class DataCache:
    """Small LRU of parsed datasets, so charts and exports do not re-read storage each time."""

    def __init__(self, store: BlobStore, capacity: int = 12):
        self.store = store
        self.capacity = capacity
        self._items: OrderedDict[str, RecoveryData] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, blob_key: str) -> RecoveryData:
        with self._lock:
            if blob_key in self._items:
                self._items.move_to_end(blob_key)
                return self._items[blob_key]
        data = RecoveryData.from_bytes(self.store.get(blob_key))
        with self._lock:
            self._items[blob_key] = data
            while len(self._items) > self.capacity:
                self._items.popitem(last=False)
        return data

    def drop(self, blob_key: str) -> None:
        with self._lock:
            self._items.pop(blob_key, None)


def applied_curves(db: Session, project_id: int) -> dict[str, ClientCurve]:
    """The client's applied recovery curves uploaded to the project, by label."""
    rows = db.execute(select(ClientCurve).where(ClientCurve.project_id == project_id,
                                                ClientCurve.kind == "applied")).scalars()
    return {row.label: row for row in rows}


def applied_face_curves(db: Session, project_id: int) -> dict[str, np.ndarray]:
    """The project's applied curves by label, converted to the face basis."""
    return {label: to_face(np.asarray(row.values, dtype=float), row.basis)
            for label, row in applied_curves(db, project_id).items()}


def effective_params(scenario: Scenario, override: ScenarioOverride | None) -> Params:
    return merge_params(scenario.params, override.params if override else None)


def summarise(res: ExtensionResult) -> dict:
    j = res.to_json()
    a, c = j["averages"], j["config"]
    return {
        "lgd_orig": a["lgd_orig"], "lgd_exp": a["lgd_exp"], "lgd_logn": a["lgd_logn"], "lgd_ll": a["lgd_ll"],
        "lgd_selected": a["lgd_selected"], "lgd_final_avg": a["lgd_final"], "change": a["change"],
        "exposure_total": a["exposure_total"], "fix_falls": c["fix_falls"],
        "shape": c["shape"], "shape_label": c["shape_label"], "status": c["status"],
        "lam": c["lam"], "mu": c["mu"], "sigma": c["sigma"], "alpha": c["alpha"], "beta": c["beta"],
        "rate": c["rate"], "report_month": c["report_month"],
        "vintage_filter": bool(c["vintage_filter"]), "vintages": vintage_note(c),
        "n": j["n"], "warnings": len(j["warnings"]),
        # the final LGD series, so the comparison charts need not load the whole payload
        "lgd_final": j["lgd_ts"]["lgd_final"],
    }


def run_one(db: Session, cache: DataCache, scenario: Scenario, dataset: Dataset, user: User) -> Result:
    """Run one scenario on one zip and upsert the Result row. Failures are recorded, not raised."""
    override = db.get(ScenarioOverride, (scenario.id, dataset.id))
    result = db.get(Result, (scenario.id, dataset.id))
    if result is None:
        result = Result(scenario_id=scenario.id, dataset_id=dataset.id, computed_by=user.id)
        db.add(result)
    result.computed_by = user.id
    result.computed_at = utcnow()
    result.stale = False
    result.curve_label = ""                 # kept for older rows; the engine takes no curve now
    try:
        params = effective_params(scenario, override)
        result.effective_params = params.model_dump()
        res = compute(cache.get(dataset.blob_key), params)
        result.status, result.error = "ok", ""
        result.payload = res.to_json()
        result.summary = summarise(res)
    except (EngineError, ParseError, StorageError, ValueError) as exc:
        result.status, result.error = "error", str(exc)
        result.payload, result.summary = {}, {}
    except Exception:                       # one zip must never take the whole run down
        log.exception("Unexpected error running scenario %s on dataset %s", scenario.id, dataset.id)
        result.status = "error"
        result.error = "The calculation failed unexpectedly. The details are in the server log"
        result.payload, result.summary = {}, {}
    db.flush()
    return result


def recompute(db: Session, cache: DataCache, result: Result) -> ExtensionResult:
    """Rebuild the full engine output (triangles included) for a stored result, using the
    parameters it was run with."""
    if result.status != "ok":
        raise EngineError(result.error or "This result has not been computed")
    if is_legacy_result(result):
        raise EngineError("This result was computed with an earlier version of the model; run the scenario again")
    params = load_params(result.effective_params)
    return compute(cache.get(result.dataset.blob_key), params)


def is_legacy_summary(summary: dict | None) -> bool:
    """True for a result stored before the app was brought in line with the slim workbook
    (20 Nov 2026). Judged on the summary, which every route loads, not the payload."""
    s = summary or {}
    return bool(s) and "lgd_ll" not in s


def is_legacy_result(result: Result) -> bool:
    return result.status == "ok" and is_legacy_summary(result.summary)


def mark_stale(db: Session, *, scenario_id: int | None = None, dataset_id: int | None = None,
               project_id: int | None = None) -> None:
    """Flag stored results that no longer reflect the current inputs."""
    stmt = update(Result).values(stale=True)
    if scenario_id is not None:
        stmt = stmt.where(Result.scenario_id == scenario_id)
    if dataset_id is not None:
        stmt = stmt.where(Result.dataset_id == dataset_id)
    if project_id is not None:
        stmt = stmt.where(Result.scenario_id.in_(
            select(Scenario.id).where(Scenario.project_id == project_id)))
    db.execute(stmt)


def before_handover_fix(summary: dict | None) -> bool:
    """True for a result computed before the hand-over fix was added (2 December 2026): its final
    LGD has no blend or isotonic correction. It can be recomputed as it stands."""
    s = summary or {}
    return bool(s) and "lgd_final_avg" not in s


def migrate_slim(session_factory) -> dict:
    """Data migration for the slim model (20 November 2026, extended 2 December 2026). Idempotent
    and cheap, so it runs at every start.

    - the old ``method`` becomes ``shape`` (1 exponential, 3 log-normal; the power law, 2, is gone
      and falls back to the default shape);
    - a MinExposure stated as a percentage is dropped, so the Rand default applies;
    - every retired parameter is removed from scenarios and per-zip overrides;
    - every result computed by the old model, or before the hand-over fix, is marked out of date.
    """
    from ..engine.params import RETIRED
    shapes = {1: "exp", 3: "logn"}

    def clean(params: dict) -> dict:
        out = {k: v for k, v in params.items() if k not in RETIRED}
        if "method" in params and "shape" not in params and params["method"] in shapes:
            out["shape"] = shapes[params["method"]]
        if params.get("min_exposure_mode") == "pct":
            out.pop("min_exposure", None)
        return out

    cleaned = stale = 0
    with session_factory() as db:
        for row in [*db.execute(select(Scenario)).scalars(), *db.execute(select(ScenarioOverride)).scalars()]:
            if any(k in (row.params or {}) for k in RETIRED):
                row.params = clean(row.params)
                cleaned += 1
        for r in db.execute(select(Result).where(Result.status == "ok", Result.stale.is_(False))).scalars():
            if is_legacy_summary(r.summary) or before_handover_fix(r.summary):
                r.stale = True
                stale += 1
        db.commit()
    if cleaned or stale:
        log.info("Slim-model migration: %d parameter set(s) cleaned, %d result(s) marked out of date", cleaned, stale)
    return {"cleaned": cleaned, "stale": stale}
