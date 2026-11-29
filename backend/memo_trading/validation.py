from __future__ import annotations
from dataclasses import dataclass, field, replace
from itertools import product
import numpy as np
import pandas as pd
from .backtest import BacktestConfig, BacktestResult, run_backtest
from .metrics import compute_metrics, sharpe
from .strategies import Strategy


def param_grid(grid: dict[str, list]) -> list[dict]:
    keys = list(grid); return [dict(zip(keys, v)) for v in product(*grid.values())]


def _score(res: BacktestResult, min_trades: int) -> float:
    return res.metrics["sharpe"] if res.metrics["trades"] >= min_trades else -1e9


def optimise(df: pd.DataFrame, cls: type[Strategy], grid: dict[str, list], cfg: BacktestConfig,
             end: int, min_trades: int = 5) -> tuple[dict, float, int]:
    best, best_s, tried = {}, -1e18, 0
    for p in param_grid(grid):
        tried += 1
        if "fast" in p and "slow" in p and p["fast"] >= p["slow"]: continue
        s = _score(run_backtest(df, cls(**p), cfg, 0, end), min_trades)
        if s > best_s: best, best_s = p, s
    return best, best_s, tried


@dataclass
class OOSReport:
    params: dict; in_sample: dict; out_of_sample: dict; combos_tried: int; overfit_flag: bool; notes: list[str]


def out_of_sample_test(df, cls, grid, cfg, split: float = 0.7, min_trades: int = 5) -> OOSReport:
    """Parameters are chosen on the first `split` of the data only; the remainder is never seen during selection."""
    cut = int(len(df) * split)
    params, _, tried = optimise(df, cls, grid, cfg, cut, min_trades)
    ins = run_backtest(df, cls(**params), cfg, 0, cut)
    oos = run_backtest(df, cls(**params), cfg, cut, len(df))
    notes = []
    is_s, oos_s = ins.metrics["sharpe"], oos.metrics["sharpe"]
    overfit = (oos_s <= 0) or (is_s > 0 and oos_s < 0.5 * is_s)
    if overfit: notes.append("out-of-sample Sharpe is non-positive or less than half of in-sample: possible overfitting")
    if oos.metrics["trades"] < 30: notes.append(f"only {oos.metrics['trades']} out-of-sample trades: statistically weak")
    return OOSReport(params, ins.metrics, oos.metrics, tried, overfit, notes)


@dataclass
class WalkForwardReport:
    folds: list[dict]; oos_equity: pd.Series; oos_metrics: dict; mean_is_sharpe: float; overfit_flag: bool; notes: list[str]


def walk_forward(df, cls, grid, cfg, n_splits: int = 4, min_trades: int = 5) -> WalkForwardReport:
    L = len(df); T = L // (n_splits + 2); train = 2 * T
    folds, curves, all_trades, is_sh = [], [], [], []
    for k in range(n_splits):
        s = k * T; tr_end = s + train; te_end = tr_end + T
        params, score, _ = optimise(df.iloc[s:te_end], cls, grid, cfg, train, min_trades)
        res = run_backtest(df.iloc[s:te_end], cls(**params), cfg, train, T + train)
        folds.append({"fold": k, "params": params, "is_sharpe": score if score > -1e8 else None,
                      "oos_sharpe": res.metrics["sharpe"], "oos_trades": res.metrics["trades"], "oos_return": res.metrics["return_pct"]})
        curves.append(res.equity.pct_change().dropna()); all_trades += res.trades
        if score > -1e8: is_sh.append(score)
    rets = pd.concat(curves); eq = (1 + rets).cumprod() * cfg.initial_equity
    m = compute_metrics(eq, all_trades, cfg.periods_per_year)
    mis = float(np.mean(is_sh)) if is_sh else 0.0
    notes = []
    overfit = m["sharpe"] <= 0 or (mis > 0 and m["sharpe"] < 0.5 * mis)
    if overfit: notes.append("walk-forward OOS performance degrades sharply versus in-sample")
    return WalkForwardReport(folds, eq, m, mis, overfit, notes)


def stress_test(df, strategy: Strategy, cfg: BacktestConfig) -> dict:
    out = {"baseline": run_backtest(df, strategy, cfg).metrics}
    out["costs_x3"] = run_backtest(df, strategy, replace(cfg, costs=cfg.costs.scaled(3))).metrics
    out["latency_plus_2_bars"] = run_backtest(df, strategy, replace(cfg, costs=replace(cfg.costs, latency_bars=cfg.costs.latency_bars + 2))).metrics
    k = len(df) // 2; shocked = df.copy()
    for col in ("open", "high", "low", "close"): shocked.iloc[k:, shocked.columns.get_loc(col)] *= 0.85  # -15% overnight gap
    out["gap_down_15pct"] = run_backtest(shocked, strategy, cfg).metrics
    return out


def regime_report(df, strategy: Strategy, cfg: BacktestConfig) -> dict:
    """Ex-post volatility terciles. For diagnosis only -- the labels use the whole sample."""
    res = run_backtest(df, strategy, cfg)
    vol = (df["high"] - df["low"]).div(df["close"]).rolling(20, min_periods=20).mean().reindex(res.equity.index)
    q1, q2 = vol.quantile([1 / 3, 2 / 3]); ret = res.equity.pct_change().fillna(0)
    out = {}
    for name, mask in (("low_vol", vol <= q1), ("mid_vol", (vol > q1) & (vol <= q2)), ("high_vol", vol > q2)):
        r = ret[mask.fillna(False)]
        out[name] = {"bars": int(len(r)), "mean_bar_return": float(r.mean()) if len(r) else 0.0, "sharpe": sharpe(r, cfg.periods_per_year) if len(r) > 2 else 0.0}
    return out
