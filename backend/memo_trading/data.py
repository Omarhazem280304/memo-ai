from __future__ import annotations
from dataclasses import dataclass, field
import numpy as np
import pandas as pd

COLUMNS = ["open", "high", "low", "close", "volume"]


@dataclass
class DataReport:
    ok: bool
    rows: int
    problems: list[str] = field(default_factory=list)
    missing_bars: int = 0
    duplicates: int = 0

    def __bool__(self): return self.ok


def validate_ohlcv(df: pd.DataFrame, freq: str | None = None, max_age_seconds: float | None = None,
                   now: pd.Timestamp | None = None) -> DataReport:
    """Validates candles. Never repairs silently: callers decide what to do with a failing report."""
    problems: list[str] = []
    if not isinstance(df.index, pd.DatetimeIndex):
        return DataReport(False, len(df), ["index must be a DatetimeIndex"])
    if df.empty:
        return DataReport(False, 0, ["empty dataset"])
    miss = [c for c in COLUMNS if c not in df.columns]
    if miss:
        return DataReport(False, len(df), [f"missing columns: {miss}"])
    dups = int(df.index.duplicated().sum())
    if dups: problems.append(f"{dups} duplicate timestamps")
    if not df.index.is_monotonic_increasing: problems.append("timestamps not sorted ascending")
    if df[COLUMNS].isna().any().any(): problems.append("NaN values present")
    num = df[COLUMNS].apply(pd.to_numeric, errors="coerce")
    if (num[["open", "high", "low", "close"]] <= 0).any().any(): problems.append("non-positive prices")
    if (num["volume"] < 0).any(): problems.append("negative volume")
    bad = (num["high"] < num[["open", "close", "low"]].max(axis=1)) | (num["low"] > num[["open", "close", "high"]].min(axis=1))
    if bad.any(): problems.append(f"{int(bad.sum())} bars violate high/low bounds")
    missing = 0
    if freq:
        expected = pd.date_range(df.index.min(), df.index.max(), freq=freq)
        missing = len(expected.difference(df.index))
        if missing: problems.append(f"{missing} missing bars at freq {freq}")
    if max_age_seconds is not None:
        ref = now if now is not None else pd.Timestamp.now(tz=df.index.tz)
        age = (ref - df.index.max()).total_seconds()
        if age > max_age_seconds: problems.append(f"stale data: last bar {age:.0f}s old (limit {max_age_seconds:.0f}s)")
    return DataReport(not problems, len(df), problems, missing, dups)


def load_csv(path: str) -> pd.DataFrame:
    df = pd.read_csv(path, parse_dates=[0], index_col=0)
    df.columns = [c.lower() for c in df.columns]
    return df.sort_index()


def synthetic_ohlcv(n: int = 2000, seed: int = 0, drift: float = 0.0, vol: float = 0.01,
                    start: str = "2023-01-01", freq: str = "1h", regimes: bool = False) -> pd.DataFrame:
    """SYNTHETIC random-walk data for tests only. Results on it say nothing about real markets."""
    rng = np.random.default_rng(seed)
    v = np.full(n, vol)
    if regimes:
        v = vol * np.where((np.arange(n) // (n // 4)) % 2 == 0, 0.5, 2.0)
    ret = rng.normal(drift, v)
    close = 100 * np.exp(np.cumsum(ret))
    open_ = np.r_[100.0, close[:-1]] * (1 + rng.normal(0, v * 0.1))
    hi = np.maximum(open_, close) * (1 + np.abs(rng.normal(0, v * 0.5)))
    lo = np.minimum(open_, close) * (1 - np.abs(rng.normal(0, v * 0.5)))
    idx = pd.date_range(start, periods=n, freq=freq, tz="UTC")
    return pd.DataFrame({"open": open_, "high": hi, "low": lo, "close": close, "volume": rng.uniform(100, 1000, n)}, index=idx)
