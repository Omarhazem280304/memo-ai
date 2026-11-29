from __future__ import annotations
from dataclasses import dataclass, field
from enum import IntEnum
import hashlib, json


class Stage(IntEnum):
    RESEARCH = 0
    CANDIDATE = 1
    PRODUCTION = 2


class PromotionError(Exception): ...


@dataclass
class Evidence:
    oos_trades: int = 0
    oos_expectancy: float | None = None
    oos_sharpe: float | None = None
    oos_max_drawdown: float | None = None
    walk_forward_sharpe: float | None = None
    overfit_flag: bool | None = None
    forward_days: int = 0
    forward_trades: int = 0
    forward_net_pnl: float | None = None
    synthetic_data: bool = False        # evidence from synthetic data can never promote anything


@dataclass
class StrategyVersion:
    strategy_id: str
    version: int
    name: str
    params: dict
    stage: Stage = Stage.RESEARCH
    evidence: Evidence = field(default_factory=Evidence)
    approved_by: str | None = None

    @property
    def fingerprint(self) -> str:
        return hashlib.sha256(json.dumps([self.name, self.params], sort_keys=True).encode()).hexdigest()[:12]


class StrategyRegistry:
    """Separate research / candidate / production versions. Rules are immutable once registered; a change = a new version."""
    MIN_OOS_TRADES, MIN_FORWARD_DAYS, MIN_FORWARD_TRADES, MAX_DD = 30, 14, 10, 0.20

    def __init__(self):
        self._v: dict[tuple[str, int], StrategyVersion] = {}

    def register(self, strategy_id: str, name: str, params: dict) -> StrategyVersion:
        ver = 1 + max([v for (s, v) in self._v if s == strategy_id], default=0)
        sv = StrategyVersion(strategy_id, ver, name, dict(params)); self._v[(strategy_id, ver)] = sv; return sv

    def get(self, strategy_id: str, version: int | None = None) -> StrategyVersion:
        if version is None: version = max(v for (s, v) in self._v if s == strategy_id)
        return self._v[(strategy_id, version)]

    def stage_of(self, strategy_id: str) -> Stage | None:
        vs = [v for (s, _), v in self._v.items() if s == strategy_id]
        return max((v.stage for v in vs), default=None)

    def production_version(self, strategy_id: str) -> StrategyVersion | None:
        for (s, _), v in self._v.items():
            if s == strategy_id and v.stage == Stage.PRODUCTION: return v
        return None

    def unmet_for_candidate(self, sv: StrategyVersion) -> list[str]:
        e, u = sv.evidence, []
        if e.synthetic_data: u.append("evidence comes from synthetic data")
        if e.oos_trades < self.MIN_OOS_TRADES: u.append(f"needs >= {self.MIN_OOS_TRADES} out-of-sample trades")
        if e.oos_expectancy is None or e.oos_expectancy <= 0: u.append("out-of-sample expectancy after costs must be positive")
        if e.oos_sharpe is None or e.oos_sharpe <= 0: u.append("out-of-sample Sharpe must be positive")
        if e.oos_max_drawdown is None or e.oos_max_drawdown > self.MAX_DD: u.append(f"out-of-sample max drawdown must be <= {self.MAX_DD:.0%}")
        if e.walk_forward_sharpe is None or e.walk_forward_sharpe <= 0: u.append("walk-forward Sharpe must be positive")
        if e.overfit_flag is None or e.overfit_flag: u.append("overfitting check missing or failed")
        return u

    def unmet_for_production(self, sv: StrategyVersion) -> list[str]:
        u = self.unmet_for_candidate(sv)
        e = sv.evidence
        if sv.stage < Stage.CANDIDATE: u.append("must be a CANDIDATE first")
        if e.forward_days < self.MIN_FORWARD_DAYS: u.append(f"needs >= {self.MIN_FORWARD_DAYS} days of forward (paper) testing")
        if e.forward_trades < self.MIN_FORWARD_TRADES: u.append(f"needs >= {self.MIN_FORWARD_TRADES} forward-test trades")
        if e.forward_net_pnl is None or e.forward_net_pnl <= 0: u.append("forward-test net P&L must be positive")
        return u

    def promote(self, strategy_id: str, to: Stage, approved_by: str, version: int | None = None) -> StrategyVersion:
        sv = self.get(strategy_id, version)
        if not approved_by: raise PromotionError("explicit human approval is required")
        unmet = self.unmet_for_candidate(sv) if to == Stage.CANDIDATE else self.unmet_for_production(sv) if to == Stage.PRODUCTION else []
        if unmet: raise PromotionError("; ".join(unmet))
        if to <= sv.stage: raise PromotionError(f"already at stage {sv.stage.name}")
        sv.stage = to; sv.approved_by = approved_by; return sv

    def update_params(self, strategy_id: str, params: dict) -> StrategyVersion:
        """Changing rules never mutates an existing version, and never inherits its stage or evidence."""
        return self.register(strategy_id, self.get(strategy_id).name, params)
