import pandas as pd
from crypto_agent.risk import position_size, daily_limit_hit
from crypto_agent.execution.simulator import Position, candle_exit
from crypto_agent.backtesting.splits import chronological_split
from crypto_agent.strategy.rules import evaluate


def test_risk_limits():
    assert position_size(1000, 100, 99, .005) == 5
    assert daily_limit_hit(-10, -11, 1000, .02)
    assert not daily_limit_hit(-10, -9, 1000, .02)


def test_stop_wins_when_stop_and_target_hit_same_candle():
    pos = Position(1, 100, 95, 110, .1, "t")
    candle = pd.Series({"low":94,"high":111})
    assert candle_exit(pos, candle) == (95, "stop")


def test_split_is_chronological():
    frame = pd.DataFrame({"v":range(10)})
    dev, val = chronological_split(frame, .7)
    assert dev.v.tolist() == list(range(7))
    assert val.v.tolist() == list(range(7,10))


def test_strategy_returns_explanation_for_insufficient_history():
    p = pd.DataFrame({"open":[1],"high":[1],"low":[1],"close":[1],"volume":[1]})
    assert evaluate(p, p).action == "hold"
