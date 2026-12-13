import pandas as pd


def detect_structure(frame: pd.DataFrame, window: int = 20) -> dict[str, bool]:
    """Classifica tendência local por pivôs aproximados; não acessa candles futuros."""
    recent = frame.iloc[-window:]
    empty = {"higher_highs": False, "lower_lows": False, "continuation": False, "reversal": False,
             "bullish_continuation": False, "bearish_continuation": False, "bullish_reversal": False, "bearish_reversal": False}
    if len(recent) < 6:
        return empty
    highs = recent.high.rolling(3, center=False).max().dropna()
    lows = recent.low.rolling(3, center=False).min().dropna()
    hh = len(highs) >= 2 and highs.iloc[-1] > highs.iloc[-2]
    ll = len(lows) >= 2 and lows.iloc[-1] < lows.iloc[-2]
    up = recent.close.iloc[-1] > recent.close.iloc[0]
    bullish_cont = bool(hh and up); bearish_cont = bool(ll and not up)
    bullish_rev = bool(up and ll); bearish_rev = bool(not up and hh)
    return {"higher_highs": bool(hh), "lower_lows": bool(ll), "continuation": bullish_cont or bearish_cont,
            "reversal": bullish_rev or bearish_rev, "bullish_continuation": bullish_cont,
            "bearish_continuation": bearish_cont, "bullish_reversal": bullish_rev, "bearish_reversal": bearish_rev}
