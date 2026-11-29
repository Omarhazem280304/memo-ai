from __future__ import annotations
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from . import __version__
from .backtest import BacktestConfig, run_backtest
from .config import DEVELOPMENT_HARD_LOCK, TradingMode
from .data import synthetic_ohlcv, validate_ohlcv
from .execution import AssistantTradingFacade, ExecutionEngine
from .strategies import REGISTRY_CLASSES


class BacktestRequest(BaseModel):
    strategy: str
    params: dict = {}
    synthetic: bool = True
    bars: int = 2000
    seed: int = 0


class ModeReq(BaseModel):
    mode: str


def create_app(engine: ExecutionEngine | None = None) -> FastAPI:
    app = FastAPI(title="MEMO Trading Backend", version=__version__)
    eng = engine or ExecutionEngine(); facade = AssistantTradingFacade(eng)
    app.state.engine = eng

    @app.get("/health")
    def health(): return {"ok": True, "version": __version__}

    @app.get("/status")
    def status(): return facade.status()

    @app.get("/dashboard")
    def dashboard():
        a = eng.broker.account()
        return {"mode": eng.mode.value, "balance": a.equity, "equity": a.equity, "positions": a.positions,
                "broker": eng.broker.name, "broker_connected": eng.broker.verify_connection(), "live_locked": DEVELOPMENT_HARD_LOCK,
                "kill_switch": eng.risk.kill_switch, "suspended": eng.risk.suspended, "limits": eng.risk.limits.__dict__,
                "trades": [f.__dict__ for f in getattr(eng.broker, "fills", [])][-50:],
                "note": "No trading results are fabricated: empty until paper/backtest runs happen."}

    @app.post("/mode")
    def set_mode(r: ModeReq):
        try: m = TradingMode(r.mode)
        except ValueError: raise HTTPException(400, "unknown mode")
        try: eng.set_mode(m)
        except Exception as e: raise HTTPException(403, str(e))
        return {"mode": eng.mode.value}

    @app.post("/kill")
    def kill(): return {"message": facade.stop_trading()}

    @app.post("/backtest")
    def backtest(r: BacktestRequest):
        cls = REGISTRY_CLASSES.get(r.strategy)
        if not cls: raise HTTPException(404, "unknown strategy")
        if not r.synthetic: raise HTTPException(501, "real-data backtests need a configured data source (not implemented yet)")
        df = synthetic_ohlcv(r.bars, r.seed); rep = validate_ohlcv(df, "1h")
        res = run_backtest(df, cls(**r.params), BacktestConfig())
        return {"synthetic_data": True, "data_ok": rep.ok, "metrics": res.metrics, "warning": "synthetic random-walk data: results carry no information about real markets"}

    return app
