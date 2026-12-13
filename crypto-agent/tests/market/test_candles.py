import pandas as pd
from crypto_agent.market.client import closed_candles, is_fresh


def test_in_progress_candle_is_discarded():
    frame = pd.DataFrame({"timestamp":pd.to_datetime(["2025-01-01T00:00:00Z","2025-01-01T00:05:00Z"]),
                          "open":[1,1],"high":[1,1],"low":[1,1],"close":[1,1],"volume":[1,1]})
    out = closed_candles(frame, "5m", pd.Timestamp("2025-01-01T00:07:00Z").to_pydatetime())
    assert len(out) == 1


def test_stale_market_data_is_rejected():
    frame = pd.DataFrame({"timestamp":pd.to_datetime(["2025-01-01T00:00:00Z"])})
    assert not is_fresh(frame, "5m", now=pd.Timestamp("2025-01-01T01:00:00Z").to_pydatetime())
