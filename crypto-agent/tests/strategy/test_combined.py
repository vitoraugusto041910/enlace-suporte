import pandas as pd
from crypto_agent.strategy.rules import evaluate


def test_candle_pattern_alone_does_not_open_position():
    n = 80
    close = [100 + (i % 2) * .02 for i in range(n)]
    rows = {"timestamp": pd.date_range("2025-01-01", periods=n, freq="5min", tz="UTC"),
            "open": close.copy(), "high": [v + .2 for v in close], "low": [v - .2 for v in close],
            "close": close.copy(), "volume": [10.0] * n}
    # Coloca um hammer claro no último candle, sem alinhamento de tendência/volume.
    rows["open"][-1], rows["close"][-1], rows["high"][-1], rows["low"][-1] = 100.2, 100.21, 100.22, 99.6
    primary = pd.DataFrame(rows)
    confirmation = primary.copy()
    confirmation["timestamp"] = pd.date_range("2025-01-01", periods=n, freq="15min", tz="UTC")
    confirmation["close"] = [110 - i * .1 for i in range(n)]
    decision = evaluate(primary, confirmation)
    assert decision.action == "hold"
    assert decision.reasons
    assert "conditions" in decision.to_dict()
