from collections.abc import Mapping
import pandas as pd


def _body(c): return abs(float(c.close) - float(c.open))
def _range(c): return max(float(c.high) - float(c.low), 1e-12)
def _bull(c): return float(c.close) > float(c.open)
def _bear(c): return float(c.close) < float(c.open)


def detect_candles(frame: pd.DataFrame) -> dict[str, bool]:
    """Avalia o último candle fechado e seus anteriores, sem consultar o futuro."""
    if len(frame) < 3:
        return {k: False for k in ("bullish_engulfing", "bearish_engulfing", "hammer", "shooting_star", "doji", "morning_star", "evening_star")}
    a, b, c = (frame.iloc[i] for i in (-3, -2, -1))
    body = _body(c); rng = _range(c)
    upper = float(c.high) - max(float(c.open), float(c.close))
    lower = min(float(c.open), float(c.close)) - float(c.low)
    small_b = _body(b) <= _range(b) * 0.35
    return {
        "bullish_engulfing": _bear(b) and _bull(c) and c.open <= b.close and c.close >= b.open,
        "bearish_engulfing": _bull(b) and _bear(c) and c.open >= b.close and c.close <= b.open,
        "hammer": lower >= 2 * max(body, rng * 0.03) and upper <= max(body * 0.5, rng * 0.08) and body / rng <= 0.4,
        "shooting_star": upper >= 2 * max(body, rng * 0.03) and lower <= max(body * 0.5, rng * 0.08) and body / rng <= 0.4,
        "doji": body / rng <= 0.1,
        "morning_star": _bear(a) and _body(a) / _range(a) >= 0.5 and small_b and _bull(c) and c.close >= (float(a.open) + float(a.close)) / 2,
        "evening_star": _bull(a) and _body(a) / _range(a) >= 0.5 and small_b and _bear(c) and c.close <= (float(a.open) + float(a.close)) / 2,
    }
