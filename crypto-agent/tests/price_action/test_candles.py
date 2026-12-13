import pandas as pd
import pytest
from crypto_agent.price_action.candles import detect_candles


def frame(rows): return pd.DataFrame(rows, columns=["open","high","low","close","volume"])


@pytest.mark.parametrize("rows,key", [
    ([(12,13,10,11,1),(11,12,9,10,1),(9,12,8,12,1)], "bullish_engulfing"),
    ([(9,12,8,11,1),(11,12,10,12,1),(12,13,9,9,1)], "bearish_engulfing"),
    ([(10,11,9,10,1),(10,11,9,10,1),(10.8,11,8,10.9,1)], "hammer"),
    ([(9,10,8,9,1),(9,10,8,9,1),(10,12,9.9,10.1,1)], "shooting_star"),
    ([(10,11,9,10,1),(10,11,9,10,1),(10,11,9,10.05,1)], "doji"),
    ([(12,13,10,10,1),(10,10.2,9.8,10,1),(10,12,9,12,1)], "morning_star"),
    ([(10,13,9,13,1),(13,13.2,12.8,13,1),(13,14,10,10,1)], "evening_star"),
])
def test_each_candle_pattern(rows, key): assert detect_candles(frame(rows))[key]
