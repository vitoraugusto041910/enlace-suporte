import pandas as pd


def detect_levels(frame: pd.DataFrame, window: int = 30, tolerance: float = 0.002) -> dict:
    """Níveis aproximados calculados somente com histórico anterior ao candle atual."""
    prior = frame.iloc[max(0, len(frame) - window - 1):-1]
    if prior.empty:
        return {"support": None, "resistance": None}
    return {"support": float(prior.low.min()), "resistance": float(prior.high.max())}


def level_events(frame: pd.DataFrame, levels: dict, tolerance: float = 0.002) -> dict[str, bool]:
    if len(frame) < 2 or levels.get("support") is None:
        return {k: False for k in ("breakout", "breakout_up", "breakout_down", "false_breakout", "pullback", "bullish_retest", "bearish_retest", "retest")}
    prev, cur = frame.iloc[-2], frame.iloc[-1]
    resistance, support = levels["resistance"], levels["support"]
    broke_up = prev.close <= resistance and cur.close > resistance
    broke_down = prev.close >= support and cur.close < support
    false_up = prev.high <= resistance and cur.high > resistance and cur.close <= resistance
    false_down = prev.low >= support and cur.low < support and cur.close >= support
    near_res = abs(float(cur.low) / resistance - 1) <= tolerance
    near_sup = abs(float(cur.high) / support - 1) <= tolerance
    bullish_retest = near_res and cur.close >= resistance
    bearish_retest = near_sup and cur.close <= support
    return {"breakout": bool(broke_up or broke_down), "breakout_up": bool(broke_up), "breakout_down": bool(broke_down),
            "false_breakout": bool(false_up or false_down),
            "pullback": bool(near_res and cur.close > resistance), "bullish_retest": bool(bullish_retest),
            "bearish_retest": bool(bearish_retest), "retest": bool(near_res or near_sup)}
