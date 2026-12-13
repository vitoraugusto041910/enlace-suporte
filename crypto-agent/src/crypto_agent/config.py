from dataclasses import dataclass
from pathlib import Path
import tomllib


@dataclass(frozen=True)
class Settings:
    symbol: str = "BTC/USDT"
    exchange: str = "binance"
    timeframe: str = "5m"
    confirmation_timeframe: str = "15m"
    initial_balance: float = 1000.0
    max_risk_fraction: float = 0.005
    daily_loss_fraction: float = 0.02
    fee_rate: float = 0.001
    slippage_rate: float = 0.0005
    atr_stop_multiple: float = 1.5
    reward_risk: float = 2.0
    volume_window: int = 20
    max_data_age_intervals: float = 2.5
    database_path: str = "crypto_agent.sqlite3"


def load_settings(path: str | Path = "config/strategy.toml") -> Settings:
    with Path(path).open("rb") as f:
        values = tomllib.load(f).get("bot", {})
    return Settings(**values)
