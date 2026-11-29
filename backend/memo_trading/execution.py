from __future__ import annotations
import pandas as pd
from .audit import AuditLog
from .broker import Broker, LiveTradingLocked, PaperBroker
from .config import DEVELOPMENT_HARD_LOCK, RiskLimits, TradingMode
from .live_gate import LiveGate, LiveAuthorization, ReadinessEvidence
from .registry import Stage, StrategyRegistry
from .risk import Decision, MarketState, OrderIntent, RiskEngine


class ExecutionEngine:
    """Deterministic, auditable order path. Only registered strategies (or an explicit user) can create orders;
    every order goes through the RiskEngine; every decision is written to the hash-chained audit log."""

    def __init__(self, broker: Broker | None = None, risk: RiskEngine | None = None,
                 registry: StrategyRegistry | None = None, audit: AuditLog | None = None):
        self.broker = broker or PaperBroker()
        self.risk = risk or RiskEngine()
        self.registry = registry or StrategyRegistry()
        self.audit = audit or AuditLog()
        self.gate = LiveGate(self.registry)
        self.mode = TradingMode.RESEARCH
        self.readiness = ReadinessEvidence()
        self.authorization: LiveAuthorization | None = None
        self.last_rejection: Decision | None = None

    # ---- mode control -----------------------------------------------------------------------
    def set_mode(self, mode: TradingMode) -> None:
        if mode == TradingMode.LIVE:
            unmet = self.gate.unmet(self.readiness, self.broker if self.broker.is_live else None, self.authorization)
            if unmet or not self.broker.is_live:
                self.audit.append("live_refused", {"unmet": unmet or ["broker is not a live adapter"]})
                raise LiveTradingLocked("; ".join(unmet or ["broker is not a live adapter"]))
        self.mode = mode; self.audit.append("mode", {"mode": mode.value})

    # ---- order path -------------------------------------------------------------------------
    def submit(self, intent: OrderIntent, market: MarketState, now: pd.Timestamp) -> Decision:
        if self.mode in (TradingMode.RESEARCH, TradingMode.BACKTEST):
            d = Decision(False, [f"orders are not executed in {self.mode.value} mode"])
        elif self.mode == TradingMode.LIVE and (DEVELOPMENT_HARD_LOCK or not self.broker.is_live):
            d = Decision(False, ["live execution is locked"])
        else:
            stage = self.registry.stage_of(intent.strategy_id) if intent.source == "strategy" else Stage.PRODUCTION
            need = Stage.PRODUCTION if self.mode == TradingMode.LIVE else Stage.RESEARCH
            if stage is None and intent.source == "strategy": d = Decision(False, [f"unknown strategy {intent.strategy_id}"])
            elif stage is not None and stage < need: d = Decision(False, [f"strategy stage {stage.name} insufficient for {self.mode.value}"])
            elif self.mode == TradingMode.PAPER and self.broker.is_live: d = Decision(False, ["paper mode must not use a live broker"])
            else:
                try:
                    acct = self.broker.account()
                except Exception as e:  # unverifiable state -> fail safe
                    self.risk.record_failure("account fetch"); d = Decision(False, [f"account state unavailable: {e}"])
                else:
                    if not acct.verified: self.risk.record_failure("account state unverified")
                    d = self.risk.check(intent, acct, market, now)
        self.audit.append("decision", {"order": intent.client_order_id, "strategy": intent.strategy_id, "symbol": intent.symbol,
                                       "side": intent.side, "qty": intent.qty, "price": intent.price, "approved": d.approved, "reasons": d.reasons, "mode": self.mode.value})
        if not d.approved:
            self.last_rejection = d; return d
        try:
            fill = self.broker.place_order(intent, market.last_price); self.risk.record_success()
            self.audit.append("fill", {"order": intent.client_order_id, "price": fill.price, "qty": fill.qty, "fee": fill.fee})
        except Exception as e:
            self.risk.record_failure("order placement"); self.audit.append("order_error", {"order": intent.client_order_id, "error": str(e)})
            self.last_rejection = Decision(False, [f"execution failed: {e}"]); return self.last_rejection
        return d

    def emergency_stop(self, reason: str = "emergency stop") -> None:
        self.risk.trigger_kill_switch(reason); self.audit.append("kill_switch", {"reason": reason})


class AssistantTradingFacade:
    """The ONLY trading surface exposed to the conversational LLM. It is read-only except for the kill switch.
    There is deliberately no method that can create, modify or enable orders, modes, limits or live trading."""

    def __init__(self, engine: ExecutionEngine):
        self._e = engine

    def status(self) -> dict:
        a = self._e.broker.account()
        return {"mode": self._e.mode.value, "broker": self._e.broker.name, "equity": a.equity, "positions": a.positions,
                "kill_switch": self._e.risk.kill_switch, "suspended": self._e.risk.suspended, "audit_ok": self._e.audit.verify(),
                "live_locked": DEVELOPMENT_HARD_LOCK}

    def explain_last_rejection(self) -> list[str]:
        return list(self._e.last_rejection.reasons) if self._e.last_rejection else []

    def stop_trading(self) -> str:
        self._e.emergency_stop("requested through assistant"); return "Trading stopped: kill switch engaged."
