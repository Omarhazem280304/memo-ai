import numpy as np, pandas as pd
from memo_trading.data import synthetic_ohlcv, validate_ohlcv
from memo_trading import indicators as ind


def test_valid_synthetic_data_passes():
    assert validate_ohlcv(synthetic_ohlcv(300), "1h")


def test_detects_missing_duplicate_stale_and_bad_bars():
    df = synthetic_ohlcv(100)
    gap = df.drop(df.index[40:43]); r = validate_ohlcv(gap, "1h"); assert not r and r.missing_bars == 3
    dup = pd.concat([df, df.iloc[[5]]]).sort_index(); assert validate_ohlcv(dup).duplicates == 1
    bad = df.copy(); bad.iloc[10, bad.columns.get_loc("high")] = bad.iloc[10]["low"] * 0.5
    assert any("high/low" in p for p in validate_ohlcv(bad).problems)
    r = validate_ohlcv(df, max_age_seconds=60, now=df.index[-1] + pd.Timedelta(minutes=10)); assert any("stale" in p for p in r.problems)
    nan = df.copy(); nan.iloc[3, 0] = np.nan; assert not validate_ohlcv(nan)
    assert not validate_ohlcv(df.reset_index(drop=True))


def test_indicator_values():
    s = pd.Series(np.arange(1.0, 31.0))
    assert ind.sma(s, 5).iloc[-1] == 28.0 and np.isnan(ind.sma(s, 5).iloc[3])
    assert ind.rsi(s, 14).iloc[-1] == 100.0                      # monotonic rise
    bb = ind.bollinger(s, 10); assert (bb["upper"].dropna() >= bb["lower"].dropna()).all()
    m = ind.macd(pd.Series(np.arange(1.0, 91.0))); assert abs(m["hist"].iloc[-1] - (m["macd"].iloc[-1] - m["signal"].iloc[-1])) < 1e-12
    df = synthetic_ohlcv(200); a = ind.atr(df); assert (a.dropna() > 0).all()
    d = ind.donchian(df, 20); assert d["upper"].iloc[25] == df["high"].iloc[5:25].max()  # excludes current bar
