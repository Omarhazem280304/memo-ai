from __future__ import annotations
from dataclasses import dataclass, field
import numpy as np
import pandas as pd
from . import indicators as ind


class Strategy:
    """Target-position strategies. generate_signals returns, for each bar, the position desired
    AFTER that bar's close using only data up to and including that bar. The backtester executes it
    on the following bar's open, which is how look-ahead bias is prevented."""
    family = "base"
    name = "base"
    assumptions: list[str] = []
    limitations: list[str] = []

    def __init__(self, **params):
        self.params = {**self.default_params(), **params}

    @classmethod
    def default_params(cls) -> dict: return {}

    def generate_signals(self, df: pd.DataFrame) -> pd.Series: raise NotImplementedError

    def describe(self) -> dict:
        return {"name": self.name, "family": self.family, "rules": self.rules(), "parameters": self.params,
                "assumptions": self.assumptions, "limitations": self.limitations}

    def rules(self) -> str: return ""


class SmaCross(Strategy):
    family, name = "trend_following", "sma_cross"
    assumptions = ["Trends persist long enough to cover costs", "Fills occur at next bar open"]
    limitations = ["Whipsaws in ranging markets", "Lagging entries and exits"]

    @classmethod
    def default_params(cls): return {"fast": 20, "slow": 50}

    def rules(self): return "Long when SMA(fast) > SMA(slow); flat otherwise."

    def generate_signals(self, df):
        f, s = ind.sma(df["close"], self.params["fast"]), ind.sma(df["close"], self.params["slow"])
        return ((f > s) & s.notna()).astype(int)


class RsiMeanReversion(Strategy):
    family, name = "mean_reversion", "rsi_mean_reversion"
    assumptions = ["Short-term oversold moves revert", "Costs are small versus the reversion edge"]
    limitations = ["Catches falling knives in strong downtrends", "Edge is easily eaten by spread"]

    @classmethod
    def default_params(cls): return {"n": 14, "entry": 30, "exit": 55}

    def rules(self): return "Enter long when RSI(n) < entry; exit when RSI(n) > exit."

    def generate_signals(self, df):
        r = ind.rsi(df["close"], self.params["n"]); pos = 0; out = []
        for v in r.to_numpy():
            if not np.isnan(v):
                if pos == 0 and v < self.params["entry"]: pos = 1
                elif pos == 1 and v > self.params["exit"]: pos = 0
            out.append(pos)
        return pd.Series(out, index=df.index)


class DonchianBreakout(Strategy):
    family, name = "breakout", "donchian_breakout"
    assumptions = ["Breakouts of the N-bar range start trends"]
    limitations = ["False breakouts in ranges", "Large adverse moves before exit"]

    @classmethod
    def default_params(cls): return {"n": 20, "exit_n": 10}

    def rules(self): return "Long on close above prior N-bar high; exit on close below prior exit_n-bar low."

    def generate_signals(self, df):
        up = ind.donchian(df, self.params["n"])["upper"]; lo = ind.donchian(df, self.params["exit_n"])["lower"]
        pos = 0; out = []
        for c, u, l in zip(df["close"].to_numpy(), up.to_numpy(), lo.to_numpy()):
            if pos == 0 and not np.isnan(u) and c > u: pos = 1
            elif pos == 1 and not np.isnan(l) and c < l: pos = 0
            out.append(pos)
        return pd.Series(out, index=df.index)


REGISTRY_CLASSES = {c.name: c for c in (SmaCross, RsiMeanReversion, DonchianBreakout)}


def assert_no_lookahead(strategy: Strategy, df: pd.DataFrame, probe_points: int = 5) -> None:
    """Signals for bar t must not change when bars after t are altered or removed."""
    full = strategy.generate_signals(df)
    n = len(df)
    for k in np.linspace(n // 3, n - 2, probe_points, dtype=int):
        trunc = strategy.generate_signals(df.iloc[: k + 1])
        if int(trunc.iloc[-1]) != int(full.iloc[k]) or not (trunc.to_numpy() == full.iloc[: k + 1].to_numpy()).all():
            raise AssertionError(f"look-ahead detected at bar {k}")
