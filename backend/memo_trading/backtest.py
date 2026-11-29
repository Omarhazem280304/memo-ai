from __future__ import annotations
from dataclasses import dataclass, field, replace
import numpy as np
import pandas as pd
from .config import RiskLimits
from .indicators import atr
from .metrics import compute_metrics
from .risk import AccountState, MarketState, OrderIntent, RiskEngine, position_size
from .strategies import Strategy


@dataclass(frozen=True)
class CostModel:
    fee_bps: float = 5.0        # per side, on notional
    spread_bps: float = 2.0     # full spread; half is paid on each side
    slippage_bps: float = 2.0   # per side
    latency_bars: int = 0       # extra bars of delay between signal and fill (0 = next bar open)

    def scaled(self, k: float) -> "CostModel":
        return replace(self, fee_bps=self.fee_bps * k, spread_bps=self.spread_bps * k, slippage_bps=self.slippage_bps * k)


@dataclass(frozen=True)
class BacktestConfig:
    initial_equity: float = 10_000.0
    limits: RiskLimits = field(default_factory=RiskLimits)
    costs: CostModel = field(default_factory=CostModel)
    atr_n: int = 14
    stop_atr_mult: float = 2.0
    periods_per_year: float = 24 * 365
    allow_short: bool = False


@dataclass
class Trade:
    entry_ts: pd.Timestamp; exit_ts: pd.Timestamp; side: int; qty: float
    entry_px: float; exit_px: float; pnl: float; costs: float; reason: str


@dataclass
class BacktestResult:
    equity: pd.Series
    trades: list[Trade]
    metrics: dict
    rejected_orders: int = 0
    params: dict = field(default_factory=dict)


def _bar_seconds(idx: pd.DatetimeIndex) -> float:
    return float(pd.Series(idx).diff().median().total_seconds()) if len(idx) > 1 else 60.0


def run_backtest(df: pd.DataFrame, strategy: Strategy, cfg: BacktestConfig | None = None,
                 start: int = 0, end: int | None = None, symbol: str = "TEST") -> BacktestResult:
    """Bar-by-bar simulation. Signals are generated from data <= bar i-1 and filled at bar i's open
    (plus cfg.costs.latency_bars). Indicator history before `start` is used for warm-up only."""
    cfg = cfg or BacktestConfig()
    end = len(df) if end is None else end
    data = df.iloc[:end]
    sig = strategy.generate_signals(data).fillna(0).astype(int).to_numpy()
    atr_s = atr(data, cfg.atr_n).to_numpy()
    o, h, l, c = (data[k].to_numpy() for k in ("open", "high", "low", "close"))
    idx = data.index
    bar_s = _bar_seconds(idx)
    limits = replace(cfg.limits, max_data_age_seconds=bar_s * 3)
    risk = RiskEngine(limits)
    cm = cfg.costs
    half = (cm.spread_bps / 2 + cm.slippage_bps) / 1e4
    fee = cm.fee_bps / 1e4

    cash = cfg.initial_equity; qty = 0.0; entry_fill = 0.0; entry_fee = 0.0; entry_ts = None; stop = None
    peak = cfg.initial_equity; day_start = cfg.initial_equity; cur_day = None
    eq: list[float] = []; times: list = []; trades: list[Trade] = []; rejected = 0; in_pos = 0; oid = 0
    halted_until_day = None; halted_forever = False

    def close_position(i: int, ref_px: float, reason: str):
        nonlocal cash, qty, entry_fill, entry_fee, entry_ts, stop
        side = 1 if qty > 0 else -1
        fill = ref_px * (1 - half) if side > 0 else ref_px * (1 + half)
        notional = abs(qty) * fill; f = notional * fee
        cash += qty * fill - f
        slip_cost = abs(qty) * abs(fill - ref_px)
        pnl = side * (fill - entry_fill) * abs(qty) - entry_fee - f
        trades.append(Trade(entry_ts, idx[i], side, abs(qty), entry_fill, fill, pnl, entry_fee + f + slip_cost, reason))
        qty = 0.0; stop = None

    for i in range(start, len(data)):
        day = idx[i].date()
        mtm_open = cash + qty * o[i]
        if day != cur_day:
            cur_day = day; day_start = mtm_open
            if halted_until_day is not None and day > halted_until_day: halted_until_day = None
        j = i - 1 - cm.latency_bars
        desired = int(sig[j]) if j >= 0 else 0
        if not cfg.allow_short and desired < 0: desired = 0
        halted = halted_forever or (halted_until_day is not None)
        if halted and desired != 0: desired = 0
        cur = 0 if qty == 0 else (1 if qty > 0 else -1)
        if desired != cur:
            if qty != 0: close_position(i, o[i], "signal")
            if desired != 0 and not np.isnan(atr_s[j]) and j >= 0:
                a = atr_s[j]; side = "buy" if desired > 0 else "sell"
                ref = o[i]; stp = ref - cfg.stop_atr_mult * a if desired > 0 else ref + cfg.stop_atr_mult * a
                equity_now = cash + qty * ref
                q = position_size(equity_now, ref, stp, limits)
                oid += 1
                intent = OrderIntent("bt", symbol, side, q, ref, stp, f"bt-{oid}", idx[i], "strategy")
                acct = AccountState(equity_now, max(peak, equity_now), day_start, {symbol: qty}, {symbol: ref})
                rng = (h[j] - l[j]) / c[j] if c[j] > 0 else 0.0
                dec = risk.check(intent, acct, MarketState(c[j], idx[j], rng), now=idx[i]) if q > 0 else None
                if dec is not None and dec.approved:
                    fill = ref * (1 + half) if desired > 0 else ref * (1 - half)
                    f = q * fill * fee
                    cash += -desired * q * fill - f
                    qty = desired * q; entry_fill = fill; entry_fee = f; entry_ts = idx[i]; stop = stp
                else:
                    rejected += 1
        # intrabar stop (also covers positions opened on this bar's open)
        if qty != 0 and stop is not None:
            if qty > 0 and l[i] <= stop: close_position(i, min(stop, o[i]), "stop")
            elif qty < 0 and h[i] >= stop: close_position(i, max(stop, o[i]), "stop")
        equity = cash + qty * c[i]
        peak = max(peak, equity)
        if qty != 0: in_pos += 1
        eq.append(equity); times.append(idx[i])
        # circuit breakers: flatten at close and halt
        if 1 - equity / peak >= limits.max_drawdown:
            if qty != 0: close_position(i, c[i], "max_drawdown"); eq[-1] = cash
            halted_forever = True
        elif 1 - equity / day_start >= limits.max_daily_loss:
            if qty != 0: close_position(i, c[i], "daily_loss"); eq[-1] = cash
            halted_until_day = day
    if qty != 0: close_position(len(data) - 1, c[-1], "end"); eq[-1] = cash
    series = pd.Series(eq, index=pd.DatetimeIndex(times))
    return BacktestResult(series, trades, compute_metrics(series, trades, cfg.periods_per_year, in_pos), rejected, dict(strategy.params))
