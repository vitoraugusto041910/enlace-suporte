from datetime import datetime, timezone
import ccxt
import pandas as pd
import numpy as np


def fetch_ohlcv(symbol: str, timeframe: str, limit: int = 300, exchange_id: str = "binance") -> pd.DataFrame:
    exchange_class = getattr(ccxt, exchange_id)
    exchange = exchange_class({"enableRateLimit": True})
    rows = exchange.fetch_ohlcv(symbol, timeframe=timeframe, limit=limit)
    frame = pd.DataFrame(rows, columns=["timestamp", "open", "high", "low", "close", "volume"])
    frame["timestamp"] = pd.to_datetime(frame.timestamp, unit="ms", utc=True)
    return closed_candles(frame, timeframe)


def closed_candles(frame: pd.DataFrame, timeframe: str, now: datetime | None = None) -> pd.DataFrame:
    minutes = int(timeframe[:-1]) if timeframe.endswith("m") else int(timeframe[:-1]) * 60
    current = pd.Timestamp(now or datetime.now(timezone.utc))
    data = frame.copy()
    data["timestamp"] = pd.to_datetime(data.timestamp, utc=True)
    # CCXT candle timestamp is its opening time; only bars whose interval has ended are closed.
    data = data.loc[data.timestamp + pd.Timedelta(minutes=minutes) <= current].sort_values("timestamp").reset_index(drop=True)
    columns = ["open", "high", "low", "close", "volume"]
    if data[columns].isna().any().any() or not np.isfinite(data[columns].to_numpy(dtype=float)).all():
        raise ValueError("OHLCV contém valores ausentes ou não finitos")
    if data.timestamp.duplicated().any():
        raise ValueError("OHLCV contém timestamps duplicados")
    if ((data.high < data[["open", "close", "low"]].max(axis=1)) |
            (data.low > data[["open", "close", "high"]].min(axis=1)) | (data.volume < 0)).any():
        raise ValueError("OHLCV contém candles inconsistentes")
    if len(data) > 1 and (data.timestamp.diff().dropna() != pd.Timedelta(minutes=minutes)).any():
        raise ValueError("OHLCV contém intervalos ausentes; ciclo bloqueado")
    return data


def is_fresh(frame: pd.DataFrame, timeframe: str, max_intervals: float = 2.5, now: datetime | None = None) -> bool:
    if frame.empty: return False
    minutes = int(timeframe[:-1])
    current = pd.Timestamp(now or datetime.now(timezone.utc))
    age = current - (pd.Timestamp(frame.timestamp.iloc[-1]) + pd.Timedelta(minutes=minutes))
    return age <= pd.Timedelta(minutes=minutes * max_intervals)
