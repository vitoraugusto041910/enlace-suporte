from dataclasses import asdict, dataclass
import pandas as pd
from crypto_agent.indicators.technical import enrich
from crypto_agent.price_action import detect_candles, detect_levels, level_events, detect_structure


@dataclass
class Decision:
    action: str
    reasons: list[str]
    conditions: dict
    stop: float | None = None
    target: float | None = None

    def to_dict(self): return asdict(self)


def evaluate(primary: pd.DataFrame, confirmation: pd.DataFrame, volume_window: int = 20,
             stop_multiple: float = 1.5, reward_risk: float = 2.0) -> Decision:
    p, c = enrich(primary), enrich(confirmation)
    if len(p) < 30 or len(c) < 30:
        return Decision("hold", ["Histórico insuficiente para aquecimento dos indicadores."], {})
    x, trend = p.iloc[-1], c.iloc[-1]
    candles = detect_candles(p)
    levels = detect_levels(p)
    events = level_events(p, levels)
    structures = detect_structure(p)
    conditions = {"ema_bullish": bool(x.ema9 > x.ema21), "confirmation_bullish": bool(trend.ema9 > trend.ema21),
                  "rsi_healthy": bool(45 <= x.rsi14 <= 70), "volume_confirmed": bool(x.volume >= p.volume.rolling(volume_window).mean().iloc[-1]),
                  "price_action": any(candles[k] for k in ("bullish_engulfing", "hammer", "morning_star")) or events["breakout_up"] or events["bullish_retest"] or structures["bullish_continuation"] or structures["bullish_reversal"],
                  "candles": candles, "levels": levels, "events": events, "structures": structures,
                  "rsi14": float(x.rsi14), "ema9": float(x.ema9), "ema21": float(x.ema21), "atr14": float(x.atr14)}
    reasons = [f"{name}: {'atendido' if ok else 'não atendido'}" for name, ok in conditions.items() if isinstance(ok, bool)]
    required = ("ema_bullish", "confirmation_bullish", "rsi_healthy", "volume_confirmed", "price_action")
    if all(conditions[k] for k in required) and pd.notna(x.atr14) and x.atr14 > 0:
        stop = float(x.close - x.atr14 * stop_multiple)
        return Decision("buy", reasons + ["Confluência dos filtros aprovada."], conditions, stop, float(x.close + (x.close - stop) * reward_risk))
    return Decision("hold", reasons + ["Confluência mínima não atingida."], conditions)
