import pandas as pd, pytest
from memo_trading.config import RiskLimits
from memo_trading.risk import AccountState, MarketState, OrderIntent, RiskEngine, position_size

NOW = pd.Timestamp("2024-01-01 12:00", tz="UTC")
MKT = MarketState(100.0, NOW - pd.Timedelta(seconds=10), 0.01)


def acct(**k): return AccountState(**{"equity": 10_000, "peak_equity": 10_000, "day_start_equity": 10_000, **k})
def order(**k):
    d = dict(strategy_id="s", symbol="X", side="buy", qty=2.0, price=100.0, stop_price=95.0, client_order_id="o1", ts=NOW)
    d.update(k); return OrderIntent(**d)


def test_good_order_approved_and_duplicate_rejected():
    r = RiskEngine(); assert r.check(order(), acct(), MKT, NOW)
    d = r.check(order(), acct(), MKT, NOW); assert not d and "duplicate" in d.reasons[0]


def test_llm_source_never_allowed():
    assert not RiskEngine().check(order(source="llm"), acct(), MKT, NOW)


@pytest.mark.parametrize("kw,frag", [
    (dict(stop_price=None), "stop price required"), (dict(stop_price=101.0), "stop must be below"),
    (dict(qty=60.0, stop_price=99.9), "notional"), (dict(qty=15.0, stop_price=90.0), "risk per trade"),
    (dict(qty=0), "qty"),
])
def test_order_validation(kw, frag):
    d = RiskEngine().check(order(**kw), acct(), MKT, NOW); assert not d and any(frag in x for x in d.reasons), d.reasons


def test_fail_safe_on_unverified_state_stale_and_volatility():
    r = RiskEngine()
    assert not r.check(order(client_order_id="a"), acct(verified=False), MKT, NOW)
    assert not r.check(order(client_order_id="b"), acct(), MarketState(100, NOW, 0.01, verified=False), NOW)
    stale = MarketState(100, NOW - pd.Timedelta(minutes=30), 0.01)
    assert any("stale" in x for x in r.check(order(client_order_id="c"), acct(), stale, NOW).reasons)
    assert any("volatility" in x for x in r.check(order(client_order_id="d"), acct(), MarketState(100, NOW, 0.5), NOW).reasons)
    assert not r.check(order(client_order_id="e"), acct(), MarketState(100, None, 0.01), NOW)


def test_daily_loss_and_drawdown_block_and_suspend():
    r = RiskEngine()
    assert any("daily loss" in x for x in r.check(order(client_order_id="a"), acct(equity=9_700), MKT, NOW).reasons)
    d = r.check(order(client_order_id="b"), acct(equity=8_900, peak_equity=10_000, day_start_equity=8_900), MKT, NOW)
    assert not d and r.suspended and "drawdown" in r.suspended
    assert not r.check(order(client_order_id="c"), acct(), MKT, NOW)       # still suspended


def test_position_and_exposure_limits():
    r = RiskEngine(RiskLimits(max_positions=1))
    a = acct(positions={"Y": 1.0}, prices={"Y": 100.0})
    assert any("positions" in x for x in r.check(order(), a, MKT, NOW).reasons)
    r2 = RiskEngine(RiskLimits(max_total_exposure=0.3))
    assert any("exposure" in x for x in r2.check(order(qty=2.0), acct(positions={"Y": 29.0}, prices={"Y": 100.0}), MKT, NOW).reasons)


def test_kill_switch_blocks_opening_but_allows_exits_and_needs_human_reset():
    r = RiskEngine(); r.trigger_kill_switch("test")
    assert not r.check(order(client_order_id="a"), acct(), MKT, NOW)
    exit_ = order(side="sell", qty=2.0, stop_price=None, client_order_id="x")
    assert r.check(exit_, acct(positions={"X": 2.0}, prices={"X": 100.0}), MKT, NOW)
    with pytest.raises(PermissionError): r.reset_kill_switch("")
    with pytest.raises(PermissionError): r.clear_suspension("omar")        # kill switch needs reset first
    r.reset_kill_switch("omar"); assert r.check(order(client_order_id="b"), acct(), MKT, NOW)


def test_consecutive_failures_auto_suspend():
    r = RiskEngine(RiskLimits(max_consecutive_failures=2)); r.record_failure("x"); assert not r.suspended
    r.record_failure("x"); assert r.suspended and not r.check(order(), acct(), MKT, NOW)


def test_position_size_respects_all_caps_and_bad_inputs():
    L = RiskLimits(); q = position_size(10_000, 100, 95, L)
    assert q * 5 <= 10_000 * L.max_risk_per_trade + 1e-9 and q * 100 <= 10_000 * L.max_order_notional_fraction
    assert position_size(10_000, 100, 100, L) == 0 and position_size(0, 100, 95, L) == 0


def test_limit_validation_refuses_dangerous_values():
    with pytest.raises(ValueError): RiskLimits(max_risk_per_trade=0.2).validate()
    with pytest.raises(ValueError): RiskLimits(max_leverage=50).validate()
