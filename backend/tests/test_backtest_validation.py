import numpy as np, pandas as pd
from dataclasses import replace
from memo_trading.backtest import BacktestConfig, CostModel, run_backtest
from memo_trading.config import RiskLimits
from memo_trading.data import synthetic_ohlcv
from memo_trading.strategies import SmaCross, RsiMeanReversion, DonchianBreakout, Strategy, assert_no_lookahead
from memo_trading.validation import out_of_sample_test, walk_forward, stress_test, regime_report
from memo_trading.metrics import max_drawdown, compute_metrics


class Cheater(Strategy):                       # peeks at the NEXT bar -> must be caught
    name = "cheater"
    def generate_signals(self, df): return (df["close"].shift(-1) > df["close"]).astype(int)


class AlwaysLong(Strategy):
    name = "always_long"
    def generate_signals(self, df): return pd.Series(1, index=df.index)


def test_all_strategies_free_of_lookahead():
    df = synthetic_ohlcv(600, 1)
    for s in (SmaCross(), RsiMeanReversion(), DonchianBreakout()): assert_no_lookahead(s, df)


def test_lookahead_detector_catches_cheater():
    try: assert_no_lookahead(Cheater(), synthetic_ohlcv(400, 2)); raise SystemExit("not caught")
    except AssertionError as e: assert "look-ahead" in str(e)


def test_costs_strictly_reduce_profit_and_are_recorded():
    df = synthetic_ohlcv(1500, 3, drift=0.0002); s = SmaCross()
    free = run_backtest(df, s, BacktestConfig(costs=CostModel(0, 0, 0)))
    paid = run_backtest(df, s, BacktestConfig(costs=CostModel(10, 5, 5)))
    assert paid.metrics["net_pnl"] < free.metrics["net_pnl"] and paid.metrics["transaction_costs"] > 0 and free.metrics["transaction_costs"] >= 0


def test_fill_on_next_open_and_never_same_bar_signal():
    df = synthetic_ohlcv(400, 4); res = run_backtest(df, AlwaysLong(), BacktestConfig(costs=CostModel(0, 0, 0)))
    first = res.trades[0] if res.trades else None
    assert res.equity.index[0] == df.index[0]
    # always-long enters on bar 1 (signal from bar 0 close) -> entry price == open of bar 1 (no costs)
    if first: assert abs(first.entry_px - df["open"].iloc[1]) < 1e-9 or first.reason in ("stop", "end")


def test_equity_accounting_matches_trades_when_flat():
    df = synthetic_ohlcv(1200, 5, drift=0.0003); cfg = BacktestConfig()
    res = run_backtest(df, SmaCross(), cfg)
    assert abs(res.equity.iloc[-1] - (cfg.initial_equity + sum(t.pnl for t in res.trades))) < 1e-6


def test_risk_limits_hold_inside_backtest():
    df = synthetic_ohlcv(1500, 6, vol=0.03); cfg = BacktestConfig(limits=RiskLimits(max_drawdown=0.05, max_daily_loss=0.02))
    res = run_backtest(df, DonchianBreakout(n=10, exit_n=5), cfg)
    # breakers flatten at the close of the breaching bar, so overshoot is bounded by a single bar's loss
    assert res.metrics["max_drawdown"] < 0.05 + 0.03
    for t in res.trades: assert t.qty * t.entry_px <= cfg.initial_equity * 3


def test_gap_crash_loss_is_bounded_by_notional_cap_and_breaker_halts():
    # A 30% overnight gap jumps over any stop, so the stop cannot protect here. What bounds the loss is the
    # order-notional cap (50% of equity) -> at most ~15% loss, after which the drawdown breaker halts trading.
    df = synthetic_ohlcv(300, 7, vol=0.001).copy(); k = 200
    for c in ("open", "high", "low", "close"): df.iloc[k:, df.columns.get_loc(c)] *= 0.7
    cfg = BacktestConfig(costs=CostModel(0, 0, 0)); res = run_backtest(df, AlwaysLong(), cfg)
    assert res.metrics["max_drawdown"] <= cfg.limits.max_order_notional_fraction * 0.30 + 0.02
    assert res.trades[-1].exit_ts == df.index[k] and res.trades[-1].reason == "stop"   # gap exit at the open, not at the stop price
    assert res.trades[-1].exit_px < res.trades[-1].entry_px * 0.75
    assert all(t.entry_ts <= df.index[k] for t in res.trades)       # breaker halted trading: no entries after the crash
    assert res.metrics["max_drawdown"] > cfg.limits.max_drawdown      # and the breach is reported honestly, not hidden


def test_metrics_math():
    class T:  # minimal trade stub
        def __init__(s, pnl): s.pnl = pnl; s.costs = 1.0
    eq = pd.Series([100, 110, 99, 120.0]); m = compute_metrics(eq, [T(10), T(-5), T(15)], 252)
    assert m["win_rate"] == 2 / 3 and m["profit_factor"] == 5.0 and m["expectancy"] == 20 / 3 and m["net_pnl"] == 20
    assert abs(max_drawdown(eq) - 0.1) < 1e-12 and m["transaction_costs"] == 3.0


def test_oos_and_walk_forward_run_and_report_honestly():
    df = synthetic_ohlcv(2400, 8)                                  # pure noise: no real edge exists
    grid = {"fast": [5, 10, 20], "slow": [30, 60]}
    rep = out_of_sample_test(df, SmaCross, grid, BacktestConfig())
    assert rep.combos_tried == 6 and set(rep.params) == {"fast", "slow"}
    wf = walk_forward(df, SmaCross, grid, BacktestConfig(), n_splits=3)
    assert len(wf.folds) == 3 and len(wf.oos_equity) > 0
    assert isinstance(rep.overfit_flag, bool) and isinstance(wf.overfit_flag, bool)


def test_stress_and_regime_reports():
    df = synthetic_ohlcv(1500, 9, regimes=True)
    st = stress_test(df, SmaCross(), BacktestConfig()); assert set(st) == {"baseline", "costs_x3", "latency_plus_2_bars", "gap_down_15pct"}
    assert st["costs_x3"]["transaction_costs"] >= st["baseline"]["transaction_costs"]
    rg = regime_report(df, SmaCross(), BacktestConfig()); assert set(rg) == {"low_vol", "mid_vol", "high_vol"}
