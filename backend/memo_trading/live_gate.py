from __future__ import annotations
from dataclasses import dataclass, field
from .config import DEVELOPMENT_HARD_LOCK, RiskLimits
from .broker import LiveBrokerAdapter
from .registry import Stage, StrategyRegistry

AUTH_PHRASE = "I AUTHORIZE LIVE TRADING WITH REAL MONEY"


@dataclass
class LiveAuthorization:
    authorized_by: str
    phrase: str
    max_capital: float
    limits: RiskLimits
    strategy_ids: tuple[str, ...]


@dataclass
class ReadinessEvidence:
    automated_tests_passed: bool = False
    strategy_validation_reproducible: bool = False
    broker_integration_verified: bool = False
    risk_controls_verified: bool = False


class LiveGate:
    """Every requirement must hold; and while DEVELOPMENT_HARD_LOCK is True nothing opens the gate."""

    def __init__(self, registry: StrategyRegistry):
        self.registry = registry

    def unmet(self, readiness: ReadinessEvidence, broker: LiveBrokerAdapter | None,
              auth: LiveAuthorization | None) -> list[str]:
        u: list[str] = []
        if DEVELOPMENT_HARD_LOCK: u.append("development hard lock is active")
        if not readiness.automated_tests_passed: u.append("automated tests have not passed")
        if not readiness.strategy_validation_reproducible: u.append("reproducible strategy validation missing")
        if not readiness.broker_integration_verified: u.append("broker integration not verified")
        if not readiness.risk_controls_verified: u.append("risk controls not verified")
        if broker is None: u.append("no official-API broker adapter configured")
        elif not broker.credentials_safe(): u.append("API key has withdrawal-type permission")
        if auth is None: u.append("no explicit user authorization")
        else:
            if auth.phrase != AUTH_PHRASE: u.append("authorization phrase mismatch")
            if auth.max_capital <= 0: u.append("user-defined capital limit missing")
            try: auth.limits.validate()
            except ValueError as e: u.append(f"invalid user risk limits: {e}")
            if not auth.strategy_ids: u.append("no approved strategies listed")
            for sid in auth.strategy_ids:
                if self.registry.production_version(sid) is None: u.append(f"strategy {sid} is not PRODUCTION-approved")
        return u

    def is_open(self, *a, **k) -> bool: return not self.unmet(*a, **k)
