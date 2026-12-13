import pandas as pd
from crypto_agent.config import Settings
from crypto_agent.execution.simulator import Position, open_position, close_position, candle_exit
from crypto_agent.risk.manager import position_size, daily_limit_hit
from crypto_agent.strategy.rules import evaluate


def run_backtest(primary: pd.DataFrame, confirmation: pd.DataFrame, settings: Settings | None = None) -> tuple[pd.DataFrame, dict]:
    cfg = settings or Settings()
    p, c = primary.copy().reset_index(drop=True), confirmation.copy().reset_index(drop=True)
    balance = cfg.initial_balance; pos = None; trades = []
    curve = ([{"timestamp": pd.Timestamp(p.timestamp.iloc[0]), "equity": cfg.initial_balance,
               "balance": cfg.initial_balance, "unrealized": 0.0}] if not p.empty else [])
    day = None; day_start_equity = cfg.initial_balance; day_realized = 0.0
    for i in range(30, len(p)):
        candle = p.iloc[i]; stamp = pd.Timestamp(candle.timestamp)
        closed_this_bar = False
        if day != stamp.date():
            day = stamp.date()
            day_start_equity = balance + (pos.quantity * float(candle.close) if pos else 0.0)
            day_realized = 0.0
        # Candle de decisão fecha em stamp+5m; só barras de confirmação já fechadas são elegíveis.
        c_hist = c.loc[c.timestamp + pd.Timedelta(minutes=15) <= stamp + pd.Timedelta(minutes=5)]
        p_hist = p.iloc[:i + 1]
        if pos:
            outcome = candle_exit(pos, candle)
            if outcome:
                cash, result = close_position(pos, outcome[0], cfg.fee_rate, cfg.slippage_rate, outcome[1])
                balance += cash; trades.append({"opened_at": pos.opened_at, "closed_at": str(stamp), "entry": pos.entry, "exit": result["exit"], "quantity": pos.quantity, "pnl": result["net_pnl"], "reason": result["reason"]}); pos = None
                day_realized += result["net_pnl"]
                closed_this_bar = True
        if pos is None and not closed_this_bar and len(c_hist) >= 30:
            d = evaluate(p_hist, c_hist, cfg.volume_window, cfg.atr_stop_multiple, cfg.reward_risk)
            # Backtest is intentionally single-pass; no parameter fitting occurs here.
            current_unrealized = (float(candle.close) - pos.entry) * pos.quantity - pos.entry_fee if pos else 0.0
            blocked = daily_limit_hit(day_realized, current_unrealized, day_start_equity, cfg.daily_loss_fraction)
            if d.action == "buy" and not blocked:
                qty = position_size(balance, float(candle.close), d.stop, cfg.max_risk_fraction)
                qty = min(qty, balance / (float(candle.close) * (1 + cfg.slippage_rate) * (1 + cfg.fee_rate)))
                opened, new_balance = open_position(balance, qty, float(candle.close), d.stop, d.target, cfg.fee_rate, cfg.slippage_rate, str(stamp))
                if opened: pos, balance = opened, new_balance
        unrealized = (float(candle.close) - pos.entry) * pos.quantity if pos else 0.0
        curve.append({"timestamp": stamp, "equity": balance + (pos.entry * pos.quantity if pos else 0) + unrealized,
                      "balance": balance, "unrealized": unrealized})
    if pos:
        cash, result = close_position(pos, float(p.iloc[-1].close), cfg.fee_rate, cfg.slippage_rate, "end_of_data")
        balance += cash; trades.append({"opened_at": pos.opened_at, "closed_at": str(p.iloc[-1].timestamp), "entry": pos.entry, "exit": result["exit"], "quantity": pos.quantity, "pnl": result["net_pnl"], "reason": "end_of_data"})
        curve.append({"timestamp": pd.Timestamp(p.iloc[-1].timestamp), "equity": balance, "balance": balance, "unrealized": 0.0})
    curve_df = pd.DataFrame(curve)
    trade_df = pd.DataFrame(trades)
    eq = curve_df.equity if not curve_df.empty else pd.Series([cfg.initial_balance])
    peak = eq.cummax(); drawdown = (eq / peak - 1).min()
    wins = int((trade_df.pnl > 0).sum()) if not trade_df.empty else 0
    metrics = {"trades": len(trade_df), "win_rate": wins / len(trade_df) if len(trade_df) else 0.0,
               "net_pnl": float(trade_df.pnl.sum()) if not trade_df.empty else 0.0,
               "max_drawdown": float(drawdown), "ending_equity": float(eq.iloc[-1])}
    return trade_df, {**metrics, "equity_curve": curve_df}
