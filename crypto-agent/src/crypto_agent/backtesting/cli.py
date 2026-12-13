import sys
import pandas as pd
from .engine import run_backtest
from .splits import chronological_split


def main():
    frame = pd.read_csv(sys.argv[1], parse_dates=["timestamp"])
    dev, validation = chronological_split(frame)
    # CSV só contém o timeframe base; agregação de confirmação preserva barras fechadas.
    indexed = frame.set_index("timestamp")
    confirm = indexed.resample("15min", label="left", closed="left").agg({"open":"first","high":"max","low":"min","close":"last","volume":"sum"}).dropna().reset_index()
    dev_trades, dev_metrics = run_backtest(dev, confirm[confirm.timestamp <= dev.timestamp.iloc[-1]])
    val_trades, val_metrics = run_backtest(validation, confirm[confirm.timestamp >= validation.timestamp.iloc[0]])
    print({"development": {k:v for k,v in dev_metrics.items() if k != "equity_curve"}, "validation": {k:v for k,v in val_metrics.items() if k != "equity_curve"}})


if __name__ == "__main__": main()
