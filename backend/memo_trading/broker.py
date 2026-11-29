from __future__ import annotations
from dataclasses import dataclass, field
from .risk import AccountState, OrderIntent


class LiveTradingLocked(RuntimeError): ...


@dataclass
class Fill:
    client_order_id: str; symbol: str; side: str; qty: float; price: float; fee: float


class Broker:
    name = "abstract"
    is_live = False
    def account(self) -> AccountState: raise NotImplementedError
    def place_order(self, intent: OrderIntent, market_price: float) -> Fill: raise NotImplementedError
    def verify_connection(self) -> bool: raise NotImplementedError


class PaperBroker(Broker):
    """Simulated broker used for paper trading / forward testing. Never touches real money."""
    name = "paper"

    def __init__(self, equity: float = 10_000.0, fee_bps: float = 5.0, slippage_bps: float = 2.0):
        self.cash = equity; self.fee = fee_bps / 1e4; self.slip = slippage_bps / 1e4
        self.positions: dict[str, float] = {}; self.prices: dict[str, float] = {}
        self.peak = equity; self.day_start = equity; self.fills: list[Fill] = []; self.connected = True

    def verify_connection(self) -> bool: return self.connected

    def account(self) -> AccountState:
        eq = self.cash + sum(q * self.prices.get(s, 0.0) for s, q in self.positions.items())
        self.peak = max(self.peak, eq)
        return AccountState(eq, self.peak, self.day_start, dict(self.positions), dict(self.prices), verified=self.connected)

    def mark(self, symbol: str, price: float) -> None: self.prices[symbol] = price

    def place_order(self, intent: OrderIntent, market_price: float) -> Fill:
        if not self.connected: raise ConnectionError("paper broker disconnected")
        sgn = 1 if intent.side == "buy" else -1
        px = market_price * (1 + sgn * self.slip); fee = intent.qty * px * self.fee
        self.cash -= sgn * intent.qty * px + fee
        self.positions[intent.symbol] = self.positions.get(intent.symbol, 0.0) + sgn * intent.qty
        if abs(self.positions[intent.symbol]) < 1e-12: self.positions.pop(intent.symbol)
        self.prices[intent.symbol] = market_price
        f = Fill(intent.client_order_id, intent.symbol, intent.side, intent.qty, px, fee); self.fills.append(f); return f


class LiveBrokerAdapter(Broker):
    """Base for official-API broker adapters (to be implemented per supported broker AFTER validation).
    Deliberately has no working implementation: unofficial automation is never used as a workaround."""
    is_live = True
    FORBIDDEN_PERMISSIONS = {"withdraw", "withdrawal", "transfer", "payout"}

    def __init__(self, permissions: set[str] | None = None):
        self.permissions = {p.lower() for p in (permissions or set())}

    def credentials_safe(self) -> bool:
        """API keys must never carry withdrawal-type permissions."""
        return not (self.permissions & self.FORBIDDEN_PERMISSIONS)

    def place_order(self, intent, market_price): raise LiveTradingLocked("no live broker adapter is enabled")
    def verify_connection(self) -> bool: return False
