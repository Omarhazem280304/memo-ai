import pandas as pd, pytest
from fastapi.testclient import TestClient
from memo_trading import config
from memo_trading.api import create_app
from memo_trading.audit import AuditLog
from memo_trading.broker import LiveBrokerAdapter, LiveTradingLocked, PaperBroker
from memo_trading.config import RiskLimits, TradingMode
from memo_trading.execution import AssistantTradingFacade, ExecutionEngine
from memo_trading.live_gate import AUTH_PHRASE, LiveAuthorization, LiveGate, ReadinessEvidence
from memo_trading.registry import Evidence, PromotionError, Stage, StrategyRegistry
from memo_trading.risk import MarketState, OrderIntent

NOW = pd.Timestamp("2024-01-01 12:00", tz="UTC"); MKT = MarketState(100.0, NOW - pd.Timedelta(seconds=5), 0.01)
def intent(i="o1", **k):
    d = dict(strategy_id="s1", symbol="X", side="buy", qty=2.0, price=100.0, stop_price=95.0, client_order_id=i, ts=NOW); d.update(k); return OrderIntent(**d)
GOOD = Evidence(oos_trades=40, oos_expectancy=3.0, oos_sharpe=0.8, oos_max_drawdown=0.1, walk_forward_sharpe=0.5, overfit_flag=False, forward_days=20, forward_trades=15, forward_net_pnl=120.0)


def engine():
    e = ExecutionEngine(PaperBroker()); e.registry.register("s1", "sma_cross", {}); return e


def test_research_mode_never_executes_and_paper_mode_does():
    e = engine(); e.broker.mark("X", 100)
    assert not e.submit(intent(), MKT, NOW)
    e.set_mode(TradingMode.PAPER); d = e.submit(intent("o2"), MKT, NOW); assert d and e.broker.positions == {"X": 2.0}


def test_unknown_strategy_and_llm_orders_rejected_in_paper():
    e = engine(); e.set_mode(TradingMode.PAPER)
    assert not e.submit(intent(strategy_id="ghost"), MKT, NOW)
    assert not e.submit(intent("o9", source="llm"), MKT, NOW)


def test_live_mode_is_impossible_in_development_even_with_everything_satisfied():
    assert config.DEVELOPMENT_HARD_LOCK is True
    e = engine(); e.registry.get("s1").evidence = GOOD
    e.registry.promote("s1", Stage.CANDIDATE, "omar"); e.registry.promote("s1", Stage.PRODUCTION, "omar")
    class Fake(LiveBrokerAdapter):
        name = "fake"
        def verify_connection(self): return True
    e.broker = Fake({"trade", "read"}); e.readiness = ReadinessEvidence(True, True, True, True)
    e.authorization = LiveAuthorization("omar", AUTH_PHRASE, 1000, RiskLimits(), ("s1",))
    with pytest.raises(LiveTradingLocked) as ex: e.set_mode(TradingMode.LIVE)
    assert "hard lock" in str(ex.value) and e.mode != TradingMode.LIVE
    assert any(x["kind"] == "live_refused" for x in e.audit.entries())


def test_live_gate_lists_every_missing_requirement_and_blocks_withdrawal_keys(monkeypatch):
    monkeypatch.setattr("memo_trading.live_gate.DEVELOPMENT_HARD_LOCK", False)
    reg = StrategyRegistry(); reg.register("s1", "x", {}); gate = LiveGate(reg)
    u = gate.unmet(ReadinessEvidence(), None, None); assert len(u) >= 6
    ok_ready = ReadinessEvidence(True, True, True, True)
    bad = LiveBrokerAdapter({"trade", "withdraw"}); auth = LiveAuthorization("omar", AUTH_PHRASE, 1000, RiskLimits(), ("s1",))
    u = gate.unmet(ok_ready, bad, auth); assert any("withdrawal" in x for x in u) and any("PRODUCTION" in x for x in u)
    reg.get("s1").evidence = GOOD; reg.promote("s1", Stage.CANDIDATE, "omar"); reg.promote("s1", Stage.PRODUCTION, "omar")
    assert gate.unmet(ok_ready, LiveBrokerAdapter({"trade"}), auth) == []
    assert any("phrase" in x for x in gate.unmet(ok_ready, LiveBrokerAdapter({"trade"}), LiveAuthorization("omar", "yes", 1000, RiskLimits(), ("s1",))))


def test_promotion_requires_evidence_approval_and_never_from_synthetic_data():
    reg = StrategyRegistry(); sv = reg.register("s", "x", {})
    with pytest.raises(PromotionError): reg.promote("s", Stage.CANDIDATE, "omar")
    sv.evidence = Evidence(**{**GOOD.__dict__, "synthetic_data": True})
    with pytest.raises(PromotionError, match="synthetic"): reg.promote("s", Stage.CANDIDATE, "omar")
    sv.evidence = GOOD
    with pytest.raises(PromotionError, match="approval"): reg.promote("s", Stage.CANDIDATE, "")
    with pytest.raises(PromotionError, match="CANDIDATE first"): reg.promote("s", Stage.PRODUCTION, "omar")
    reg.promote("s", Stage.CANDIDATE, "omar"); assert reg.stage_of("s") == Stage.CANDIDATE


def test_changing_parameters_creates_new_unpromoted_version():
    reg = StrategyRegistry(); sv = reg.register("s", "x", {"a": 1}); sv.evidence = GOOD; reg.promote("s", Stage.CANDIDATE, "omar")
    v2 = reg.update_params("s", {"a": 2}); assert v2.version == 2 and v2.stage == Stage.RESEARCH and v2.evidence.oos_trades == 0
    assert reg.get("s", 1).params == {"a": 1} and v2.fingerprint != sv.fingerprint


def test_paper_broker_disconnect_fails_safe_and_auto_suspends():
    e = engine(); e.set_mode(TradingMode.PAPER); e.broker.connected = False
    for i in range(3): assert not e.submit(intent(f"f{i}"), MKT, NOW)
    assert e.risk.suspended


def test_audit_chain_detects_tampering():
    a = AuditLog(); [a.append("k", {"i": i}) for i in range(5)]; assert a.verify()
    a._db.execute("UPDATE audit SET payload='{\"i\": 99}' WHERE id=3"); assert not a.verify()


def test_assistant_facade_cannot_trade_only_stop():
    f = AssistantTradingFacade(engine())
    public = {n for n in dir(f) if not n.startswith("_")}
    assert public == {"status", "explain_last_rejection", "stop_trading"}
    assert f.status()["live_locked"] is True and "stopped" in f.stop_trading().lower() and f._e.risk.kill_switch


def test_api_refuses_live_labels_synthetic_and_never_fakes_results():
    c = TestClient(create_app())
    assert c.get("/health").json()["ok"]
    assert c.post("/mode", json={"mode": "live"}).status_code == 403
    assert c.post("/mode", json={"mode": "paper"}).json()["mode"] == "paper"
    d = c.get("/dashboard").json(); assert d["trades"] == [] and d["live_locked"] is True
    r = c.post("/backtest", json={"strategy": "sma_cross"}).json(); assert r["synthetic_data"] is True and "warning" in r
    assert c.post("/backtest", json={"strategy": "sma_cross", "synthetic": False}).status_code == 501
    assert c.post("/kill").status_code == 200 and c.get("/status").json()["kill_switch"] is True
