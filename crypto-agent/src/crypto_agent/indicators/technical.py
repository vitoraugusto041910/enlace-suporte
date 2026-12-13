import pandas as pd


def enrich(frame: pd.DataFrame) -> pd.DataFrame:
    data = frame.copy()
    for col in ("open", "high", "low", "close", "volume"):
        data[col] = pd.to_numeric(data[col], errors="coerce")
    data["ema9"] = data.close.ewm(span=9, adjust=False).mean()
    data["ema21"] = data.close.ewm(span=21, adjust=False).mean()
    delta = data.close.diff()
    gain, loss = delta.clip(lower=0), -delta.clip(upper=0)
    avg_gain = gain.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0, float("nan"))
    data["rsi14"] = 100 - (100 / (1 + rs))
    data.loc[(avg_loss == 0) & (avg_gain > 0), "rsi14"] = 100.0
    data.loc[(avg_loss == 0) & (avg_gain == 0), "rsi14"] = 50.0
    tr = pd.concat([data.high - data.low,
                    (data.high - data.close.shift()).abs(),
                    (data.low - data.close.shift()).abs()], axis=1).max(axis=1)
    data["atr14"] = tr.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    data["volume_sma20"] = data.volume.rolling(20, min_periods=20).mean()
    return data
