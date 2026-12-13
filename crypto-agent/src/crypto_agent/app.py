"""Ciclo contínuo de paper trading; consulta somente endpoints públicos."""
from pathlib import Path
import time
from crypto_agent.config import load_settings
from crypto_agent.market.client import fetch_ohlcv, is_fresh
from crypto_agent.execution.paper_engine import process_latest
from crypto_agent.storage.database import Store


def main():
    root = Path(__file__).resolve().parents[2]
    cfg = load_settings(root / "config" / "strategy.toml")
    store = Store(root / cfg.database_path)
    interval = int(cfg.timeframe[:-1]) * 60
    print(f"Paper trading iniciado para {cfg.symbol} ({cfg.timeframe}); Ctrl+C encerra.")
    while True:
        try:
            primary = fetch_ohlcv(cfg.symbol, cfg.timeframe, exchange_id=cfg.exchange)
            confirmation = fetch_ohlcv(cfg.symbol, cfg.confirmation_timeframe, exchange_id=cfg.exchange)
            if is_fresh(primary, cfg.timeframe, cfg.max_data_age_intervals):
                print(process_latest(store, primary, confirmation, cfg))
            else:
                print("Dados fechados desatualizados; ciclo ignorado.")
        except Exception as exc:
            print(f"Falha de dados; nenhum ciclo executado: {exc}")
        time.sleep(max(5, interval - (int(time.time()) % interval) + 2))


if __name__ == "__main__":
    main()
