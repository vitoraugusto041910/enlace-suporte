import pandas as pd
from crypto_agent.price_action import detect_levels, level_events, detect_structure


def test_support_resistance_exclude_current_candle():
    f = pd.DataFrame({"high":[10,11,12],"low":[5,6,7],"close":[8,9,11]})
    assert detect_levels(f, 10) == {"support":5.0,"resistance":11.0}


def test_breakout_detected():
    f = pd.DataFrame({"high":[10,11,13],"low":[8,9,11],"close":[9,10,12]})
    levels = {"support":8.0,"resistance":11.0}
    assert level_events(f, levels)["breakout"]


def test_false_breakout_detected():
    f = pd.DataFrame({"high":[10,11,12],"low":[8,9,9],"close":[9,10,10.5]})
    assert level_events(f, {"support":8.0,"resistance":11.0})["false_breakout"]


def test_retest_detected():
    f = pd.DataFrame({"high":[10,11,11.1],"low":[8,9,10.99],"close":[9,10,11]})
    assert level_events(f, {"support":8.0,"resistance":11.0})["retest"]


def test_pullback_detected():
    f = pd.DataFrame({"high":[10,11,12],"low":[8,9,10.99],"close":[9,11.2,11.1]})
    assert level_events(f, {"support":8.0,"resistance":11.0})["pullback"]


def test_structure_returns_continuation_and_reversal_flags():
    f = pd.DataFrame({"high":range(10,30),"low":range(5,25),"close":range(7,27)})
    result = detect_structure(f)
    assert result["continuation"]
    assert "reversal" in result


def test_reversal_structure_detected():
    f = pd.DataFrame({"high":[10]*7,"low":[8,8,8,8,8,8,7],"close":[8,8.2,8.4,8.6,8.8,9,9.2]})
    assert detect_structure(f)["reversal"]
