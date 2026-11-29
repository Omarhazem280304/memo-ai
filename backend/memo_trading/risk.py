from __future__ import annotations
from dataclasses import dataclass, field
import pandas as pd
from .config import RiskLimits


@dataclass(frozen=True)
class OrderIntent:
    strategy_id: str
    symbol: str
    side: str                 # 'buy' | 'sell'
    qty: float
    price: float              # reference price used for risk maths
    stop_price: float | None  # required for any order that opens/increases risk
    client_order_id: str
    ts: pd.Timestamp | None = None
    source: str = "strategy"  # 'strategy' | 'user'. 'llm' is always rejected.


@dataclass
class AccountState:
    equity: float
    peak_equity: float
    day_start_equity: float
    positions: dict[str, float] = field(default_factory=dict)   # symbol -> signed qty
    prices: dict[str, float] = field(default_factory=dict)      # symbol -> last price
    verified: bool = True     # False if state could not be confirmed with the broker


@dataclass
class MarketState:
    last_price: float
    last_bar_ts: pd.Timestamp | None
    last_bar_range_fraction: float = 0.0
    verified: bool = True


@dataclass
class Decision:
    approved: bool
    reasons: list[str] = field(default_factory=list)

    def __bool__(self): return self.approved


def position_size(equity: float, entry: float, stop: float, limits: RiskLimits) -> float:
    """Largest quantity satisfying per-trade risk, order-notional, exposure and leverage caps."""
    dist = abs(entry - stop)
    if equity <= 0 or entry <= 0 or dist <= 0:
        return 0.0
    by_risk = equity * limits.max_risk_per_trade / dist
    cap_notional = equity * min(limits.max_order_notional_fraction, limits.max_total_exposure, limits.max_leverage)
    return max(0.0, min(by_risk, cap_notional / entry))


class RiskEngine:
    """Independent of the conversational AI and of any strategy. Fails safe: anything unverifiable is rejected."""

    def __init__(self, limits: RiskLimits | None = None):
        self.limits = limits or RiskLimits()
        self.limits.validate()
        self.kill_switch = False
        self.suspended: str | None = None     # reason string while auto-suspended
        self._seen_ids: set[str] = set()
        self._failures = 0

    # ---- controls -------------------------------------------------------------------------
    def trigger_kill_switch(self, reason: str = "manual") -> None:
        self.kill_switch = True; self.suspended = f"kill switch: {reason}"

    def record_failure(self, what: str) -> None:
        self._failures += 1
        if self._failures >= self.limits.max_consecutive_failures:
            self.suspended = f"auto-suspended after {self._failures} consecutive failures ({what})"

    def record_success(self) -> None:
        self._failures = 0

    def clear_suspension(self, authorized_by: str) -> None:
        if not authorized_by:
            raise PermissionError("an explicit human authorizer is required to clear a suspension")
        if self.kill_switch:
            raise PermissionError("kill switch must be reset explicitly with reset_kill_switch()")
        self.suspended = None; self._failures = 0

    def reset_kill_switch(self, authorized_by: str) -> None:
        if not authorized_by:
            raise PermissionError("an explicit human authorizer is required")
        self.kill_switch = False; self.suspended = None; self._failures = 0

    # ---- evaluation -----------------------------------------------------------------------
    @staticmethod
    def _is_reducing(intent: OrderIntent, account: AccountState) -> bool:
        pos = account.positions.get(intent.symbol, 0.0)
        if pos == 0: return False
        signed = intent.qty if intent.side == "buy" else -intent.qty
        return pos * signed < 0 and abs(signed) <= abs(pos) + 1e-12

    def gross_exposure(self, account: AccountState) -> float:
        return sum(abs(q) * account.prices.get(s, 0.0) for s, q in account.positions.items())

    def check(self, intent: OrderIntent, account: AccountState, market: MarketState,
              now: pd.Timestamp | None = None) -> Decision:
        L = self.limits; why: list[str] = []
        if intent.source == "llm" or intent.source not in ("strategy", "user"):
            return Decision(False, [f"order source '{intent.source}' is not allowed to place orders"])
        if intent.side not in ("buy", "sell"): why.append("invalid side")
        if not (intent.qty > 0): why.append("qty must be > 0")
        if not (intent.price > 0): why.append("price must be > 0")
        if not account.verified: why.append("account state could not be verified")
        if not market.verified: why.append("market data could not be verified")
        if why: return Decision(False, why)
        reducing = self._is_reducing(intent, account)
        if intent.client_order_id in self._seen_ids:
            return Decision(False, [f"duplicate client_order_id {intent.client_order_id}"])
        if reducing:   # exits are always allowed (when state is verified): they only remove risk
            self._seen_ids.add(intent.client_order_id)
            return Decision(True, ["reducing order"])

        if self.kill_switch: why.append("kill switch active")
        if self.suspended: why.append(f"trading suspended: {self.suspended}")
        if intent.stop_price is None: why.append("stop price required")
        else:
            if intent.side == "buy" and intent.stop_price >= intent.price: why.append("buy stop must be below price")
            if intent.side == "sell" and intent.stop_price <= intent.price: why.append("sell stop must be above price")
        if market.last_bar_ts is None: why.append("no market timestamp")
        elif now is not None:
            age = (now - market.last_bar_ts).total_seconds()
            if age > L.max_data_age_seconds: why.append(f"stale market data ({age:.0f}s)")
        else: why.append("no clock reference to verify data freshness")
        if market.last_bar_range_fraction > L.max_bar_range_fraction:
            why.append(f"abnormal volatility (bar range {market.last_bar_range_fraction:.1%})")
        if account.equity <= 0: why.append("non-positive equity")
        else:
            dd = 1 - account.equity / account.peak_equity if account.peak_equity > 0 else 0
            if dd >= L.max_drawdown:
                self.suspended = f"max drawdown {dd:.1%} reached"; why.append(self.suspended)
            dl = 1 - account.equity / account.day_start_equity if account.day_start_equity > 0 else 0
            if dl >= L.max_daily_loss: why.append(f"max daily loss {dl:.1%} reached")
            notional = intent.qty * intent.price
            if notional > account.equity * L.max_order_notional_fraction + 1e-9: why.append("order notional too large")
            if intent.stop_price is not None:
                risk = intent.qty * abs(intent.price - intent.stop_price)
                if risk > account.equity * L.max_risk_per_trade * 1.0001: why.append(f"risk per trade {risk/account.equity:.2%} exceeds limit")
            cap = min(L.max_total_exposure, L.max_leverage)
            if (self.gross_exposure(account) + notional) > account.equity * cap + 1e-9: why.append("total exposure/leverage limit exceeded")
        open_syms = {s for s, q in account.positions.items() if q != 0}
        if intent.symbol not in open_syms and len(open_syms) >= L.max_positions: why.append("max simultaneous positions reached")
        if why: return Decision(False, why)
        self._seen_ids.add(intent.client_order_id)
        return Decision(True, [])
