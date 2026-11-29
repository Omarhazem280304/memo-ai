from __future__ import annotations
import math
import numpy as np
import pandas as pd


def max_drawdown(equity: pd.Series) -> float:
    if len(equity) == 0: return 0.0
    peak = equity.cummax()
    return float(((peak - equity) / peak).max())


def sharpe(returns: pd.Series, periods_per_year: float) -> float:
    sd = returns.std(ddof=1)
    if not np.isfinite(sd) or sd == 0: return 0.0
    return float(returns.mean() / sd * math.sqrt(periods_per_year))


def sortino(returns: pd.Series, periods_per_year: float) -> float:
    dn = returns[returns < 0]
    dd = math.sqrt((dn ** 2).sum() / len(returns)) if len(returns) else 0.0
    if dd == 0: return 0.0
    return float(returns.mean() / dd * math.sqrt(periods_per_year))


def compute_metrics(equity: pd.Series, trades: list, periods_per_year: float, in_position_bars: int | None = None) -> dict:
    ret = equity.pct_change().dropna()
    pnls = [t.pnl for t in trades]
    wins = [p for p in pnls if p > 0]; losses = [p for p in pnls if p < 0]
    gross_win, gross_loss = sum(wins), -sum(losses)
    n = len(trades)
    return {
        "net_pnl": float(equity.iloc[-1] - equity.iloc[0]) if len(equity) else 0.0,
        "return_pct": float(equity.iloc[-1] / equity.iloc[0] - 1) if len(equity) else 0.0,
        "trades": n,
        "win_rate": (len(wins) / n) if n else None,
        "profit_factor": (gross_win / gross_loss) if gross_loss > 0 else (None if gross_win == 0 else float("inf")),
        "expectancy": (sum(pnls) / n) if n else None,
        "sharpe": sharpe(ret, periods_per_year),
        "sortino": sortino(ret, periods_per_year),
        "max_drawdown": max_drawdown(equity),
        "transaction_costs": float(sum(t.costs for t in trades)),
        "exposure": (in_position_bars / len(equity)) if (in_position_bars is not None and len(equity)) else None,
        "trades_per_1000_bars": (n / len(equity) * 1000) if len(equity) else 0.0,
    }
