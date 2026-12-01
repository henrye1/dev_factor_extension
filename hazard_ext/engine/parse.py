"""Read a risk-suite debug zip into a compact, serialisable RecoveryData object.

Two members of the zip are used, as in the workbook: ``runoff_triangle.csv`` (balance by default
vintage and month since default, the only data the model needs) and ``debug.json`` (the
category and the InterestRate used as the default discount rate).
"""
from __future__ import annotations

import io
import json
import zipfile
from dataclasses import dataclass, field
from typing import BinaryIO

import numpy as np
import pandas as pd

RUNOFF_COLUMNS = ["EventType", "CohortDate", "Bucket", "ExposureAmount"]
MAX_BUCKET = 2000
MAX_RUNOFF_BYTES = 200 * 1024 * 1024
MAX_JSON_BYTES = 5 * 1024 * 1024
MAX_COHORTS = 5000


class ParseError(ValueError):
    """The uploaded file is not a usable debug zip."""


@dataclass
class RunoffBlock:
    """Balance by default vintage and month since default, for one EventType."""

    cohort: np.ndarray        # int32[C], the vintage as yyyymmdd, ascending
    X: np.ndarray             # float64[C, K], balance at bucket k = 0 .. K-1 (0 where no row)
    obs: np.ndarray           # bool[C, K], True where the run-off file has a row for (c, k)

    @property
    def months(self) -> np.ndarray:
        return self.cohort // 100                     # yyyymm

    @property
    def last(self) -> np.ndarray:
        """Last bucket of each cohort: its number of rows less one, as the workbook counts it."""
        return self.obs.sum(axis=1) - 1


def month_text(yyyymm: int) -> str:
    return f"{yyyymm // 100:04d}-{yyyymm % 100:02d}"


def month_index(yyyymm: int) -> int:
    return (yyyymm // 100) * 12 + yyyymm % 100 - 1


def index_month(i: int) -> int:
    return (i // 12) * 100 + i % 12 + 1


def structure_problem(block: RunoffBlock) -> str:
    """'' when every cohort starts at bucket 0, runs month by month with no gaps, has no negative
    balance and no balance that comes back after reaching zero (the workbook's StructOK)."""
    K = block.obs.shape[1]
    contiguous = block.obs == (np.arange(K)[None, :] <= block.last[:, None])
    if not contiguous.all():
        return f"vintage {month_text(int(block.months[np.nonzero(~contiguous.all(axis=1))[0][0]]))} skips a month"
    if (block.X < 0).any():
        return "a balance is negative"
    comeback = (block.X[:, :-1] == 0) & (block.X[:, 1:] > 0) & block.obs[:, 1:]
    if comeback.any():
        return f"a balance of vintage {month_text(int(block.months[np.nonzero(comeback.any(axis=1))[0][0]]))} comes back from zero"
    return ""


@dataclass
class RecoveryData:
    category: str
    meta: dict                                        # debug.json
    event_types: list[str]
    runoff: dict[str, RunoffBlock]
    identical_runoff: bool = True
    _cache: dict = field(default_factory=dict, repr=False, compare=False)

    def block(self, event: str | None) -> RunoffBlock:
        ev = event or self.event_types[0]
        if ev not in self.runoff:
            raise ParseError(f"EventType '{ev}' is not in this file (available: {', '.join(self.event_types)})")
        return self.runoff[ev]

    @property
    def rate_in_file(self) -> float | None:
        """InterestRate from debug.json, the workbook's default discount rate."""
        try:
            return float(self.meta["Parameters"]["InterestRate"])
        except (KeyError, TypeError, ValueError):
            return None

    def profile(self) -> dict:
        """What the upload page shows about the zip."""
        ev = self.event_types[0]
        blk = self.block(ev)
        last = blk.last
        end = int(max(month_index(int(m)) + int(k) for m, k in zip(blk.months, last)))
        problem = structure_problem(blk)
        return {
            "category": self.category,
            "event_types": self.event_types,
            "rows": int(blk.obs.sum()),
            "cohort_count": int(len(blk.cohort)),
            "cohort_first": month_text(int(blk.months.min())),
            "cohort_last": month_text(int(blk.months.max())),
            "last_bucket": int(last.max()),
            "report_month_data": month_text(index_month(end)),
            "rate_in_file": self.rate_in_file,
            "opening_exposure": float(blk.X[:, 0].sum()),
            "structure_ok": not problem,
            "structure_problem": problem,
        }

    # ----------------------------------------------------------- serialisation
    def to_bytes(self) -> bytes:
        buf = io.BytesIO()
        stored = self.event_types[:1] if self.identical_runoff else self.event_types
        arrays = {}
        for i, ev in enumerate(stored):
            blk = self.runoff[ev]
            arrays[f"runoff_cohort_{i}"] = blk.cohort.astype(np.int32)
            arrays[f"runoff_x_{i}"] = blk.X
            arrays[f"runoff_obs_{i}"] = blk.obs
        header = json.dumps({"category": self.category, "meta": self.meta, "runoff_events": self.event_types,
                             "identical_runoff": self.identical_runoff})
        np.savez_compressed(buf, header=np.array(header), **arrays)
        return buf.getvalue()

    @classmethod
    def from_bytes(cls, data: bytes) -> "RecoveryData":
        """Also reads datasets stored by earlier versions (their lgd_recovery blocks are ignored)."""
        z = np.load(io.BytesIO(data), allow_pickle=False)
        h = json.loads(str(z["header"]))
        events = h.get("runoff_events") or []
        if not events:
            raise ParseError("This zip was stored without its runoff_triangle data. Upload the zip again")
        identical = bool(h.get("identical_runoff", True))

        def blk(i):
            return RunoffBlock(cohort=z[f"runoff_cohort_{i}"], X=z[f"runoff_x_{i}"], obs=z[f"runoff_obs_{i}"].astype(bool))

        runoff = {ev: blk(0) for ev in events} if identical else {ev: blk(i) for i, ev in enumerate(events)}
        return cls(category=h["category"], meta=h["meta"], event_types=events, runoff=runoff,
                   identical_runoff=identical)


def runoff_blocks(df: pd.DataFrame) -> tuple[dict[str, RunoffBlock], bool]:
    """Parse the run-off table into one block per EventType. Returns (blocks, identical)."""
    missing = [c for c in RUNOFF_COLUMNS if c not in df.columns]
    if missing:
        raise ParseError("runoff_triangle is missing column(s): " + ", ".join(missing))
    if df.empty:
        raise ParseError("runoff_triangle has no rows")
    dates = pd.to_datetime(df["CohortDate"], errors="coerce")
    if dates.isna().any():
        raise ParseError("runoff_triangle has a CohortDate that is not a date")
    cohort_all = (dates.dt.year * 10000 + dates.dt.month * 100 + dates.dt.day).to_numpy().astype(np.int64)
    try:
        bucket_all = df["Bucket"].astype(float).to_numpy()
        expo_all = df["ExposureAmount"].astype(float).to_numpy()
    except (TypeError, ValueError) as exc:
        raise ParseError(f"runoff_triangle has non-numeric values: {exc}") from None
    if not np.isfinite(expo_all).all():
        raise ParseError("runoff_triangle has blank or non-numeric ExposureAmount values")
    if (not np.isfinite(bucket_all).all() or (bucket_all != np.floor(bucket_all)).any()
            or bucket_all.min() < 0 or bucket_all.max() > MAX_BUCKET):
        raise ParseError(f"runoff_triangle Bucket must be whole numbers between 0 and {MAX_BUCKET}")
    bucket_all = bucket_all.astype(int)
    event_col = df["EventType"].astype(str).to_numpy()
    events = list(dict.fromkeys(event_col))
    if len(events) > 20:
        raise ParseError("runoff_triangle has more than 20 EventTypes")
    blocks: dict[str, RunoffBlock] = {}
    for ev in events:
        sel = event_col == ev
        cohorts, inv = np.unique(cohort_all[sel], return_inverse=True)
        if len(cohorts) > MAX_COHORTS:
            raise ParseError(f"runoff_triangle has more than {MAX_COHORTS} vintages")
        K = int(bucket_all[sel].max()) + 1
        X = np.zeros((len(cohorts), K))
        obs = np.zeros((len(cohorts), K), dtype=bool)
        if pd.Series(inv * K + bucket_all[sel]).duplicated().any():
            raise ParseError(f"runoff_triangle has the same vintage and bucket twice (EventType {ev})")
        X[inv, bucket_all[sel]] = expo_all[sel]
        obs[inv, bucket_all[sel]] = True
        blocks[ev] = RunoffBlock(cohort=cohorts.astype(np.int32), X=X, obs=obs)
    first = blocks[events[0]]
    identical = all(np.array_equal(blocks[ev].cohort, first.cohort) and np.array_equal(blocks[ev].X, first.X)
                    and np.array_equal(blocks[ev].obs, first.obs) for ev in events[1:])
    if identical:
        blocks = {ev: first for ev in events}
    return blocks, identical


def from_runoff_frame(df: pd.DataFrame, category: str = "", meta: dict | None = None) -> RecoveryData:
    blocks, identical = runoff_blocks(df)
    return RecoveryData(category=str(category), meta=meta or {}, event_types=list(blocks), runoff=blocks,
                        identical_runoff=identical)


def _find_member(zf: zipfile.ZipFile, name: str) -> str | None:
    for info in zf.infolist():
        if info.filename.replace("\\", "/").split("/")[-1].lower() == name:
            return info.filename
    return None


def _no_constants(name: str):
    raise ValueError(f"{name} is not allowed in debug.json")


def parse_zip(source: str | BinaryIO) -> RecoveryData:
    """Parse a debug zip (path or binary file object)."""
    try:
        zf = zipfile.ZipFile(source)
    except zipfile.BadZipFile:
        raise ParseError("Not a valid zip file") from None
    with zf:
        runoff_name = _find_member(zf, "runoff_triangle.csv")
        if runoff_name is None:
            raise ParseError("The zip does not contain runoff_triangle.csv")
        if zf.getinfo(runoff_name).file_size > MAX_RUNOFF_BYTES:
            raise ParseError("runoff_triangle.csv is larger than 200 MB uncompressed")
        meta: dict = {}
        json_name = _find_member(zf, "debug.json")
        if json_name is not None:
            if zf.getinfo(json_name).file_size > MAX_JSON_BYTES:
                raise ParseError("debug.json is larger than 5 MB")
            try:
                meta = json.loads(zf.read(json_name).decode("utf-8-sig"), parse_constant=_no_constants)
            except (ValueError, UnicodeDecodeError, RecursionError):
                raise ParseError("debug.json is not valid JSON") from None
            except (RuntimeError, NotImplementedError, zipfile.BadZipFile, OSError):
                raise ParseError("debug.json could not be read from the zip (encrypted or damaged)") from None
            if not isinstance(meta, dict):
                raise ParseError("debug.json must hold a JSON object")
        try:
            with zf.open(runoff_name) as fh:
                df = pd.read_csv(fh, float_precision="round_trip")
        except Exception as exc:  # pandas and zipfile raise several error types
            raise ParseError(f"runoff_triangle.csv could not be read: {exc}") from None
    category = str(meta.get("Category1", "")).strip()[:100]
    return from_runoff_frame(df, category=category, meta=meta)
