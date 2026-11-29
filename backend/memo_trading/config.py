from __future__ import annotations
from dataclasses import dataclass
from enum import Enum

# Hard lock for the development phase. While True, live execution is impossible no matter what any
# setting, flag, authorization record or caller says. Flipping this is a deliberate code change
# made by the owner AFTER every LiveGate requirement is met -- never by an automated process.
DEVELOPMENT_HARD_LOCK: bool = True


class TradingMode(str, Enum):
    RESEARCH = "research"
    BACKTEST = "backtest"
    PAPER = "paper"
    LIVE = "live"


@dataclass(frozen=True)
class RiskLimits:
    """User-configured limits. Defaults are deliberately conservative."""
    max_risk_per_trade: float = 0.005      # fraction of equity risked on a single trade
    max_daily_loss: float = 0.02           # fraction of start-of-day equity
    max_drawdown: float = 0.10             # fraction from equity peak
    max_total_exposure: float = 1.0        # gross notional / equity
    max_positions: int = 3
    max_leverage: float = 1.0
    max_order_notional_fraction: float = 0.5   # single order notional / equity
    max_data_age_seconds: float = 120.0
    max_bar_range_fraction: float = 0.15   # abnormal-volatility guard: (high-low)/close of last bar
    max_consecutive_failures: int = 3      # connection / execution failures before auto-suspend

    def validate(self) -> None:
        for name, v in self.__dict__.items():
            if isinstance(v, (int, float)) and v <= 0:
                raise ValueError(f"risk limit {name} must be > 0")
        if self.max_risk_per_trade > 0.05:
            raise ValueError("max_risk_per_trade above 5% is refused")
        if self.max_leverage > 10:
            raise ValueError("leverage above 10x is refused")
