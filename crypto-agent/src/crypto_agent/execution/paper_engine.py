import pandas as pd
from crypto_agent.execution.simulator import Position, open_position, close_position, candle_exit
from crypto_agent.risk.manager import position_size, daily_limit_hit
from crypto_agent.strategy.rules import evaluate


def process_latest(store, primary, confirmation, settings):
    """Processa no máximo uma vez cada candle fechado; não existe interface de ordens reais."""
    if primary.empty:
        return "Sem candles fechados."
    candle = primary.iloc[-1]
    stamp = pd.Timestamp(candle.timestamp)
    if store.candle_processed(stamp):
        return "Este candle já foi processado."
    balance, saved = store.load_state(settings.initial_balance)
    position = Position(**saved) if saved else None
    decision = evaluate(primary, confirmation, settings.volume_window, settings.atr_stop_multiple, settings.reward_risk)
    trade = None

    day = stamp.date().isoformat()
    equity_before = balance + (position.quantity * float(candle.close) if position else 0)
    day_start = store.daily_start(day, equity_before)
    if position:
        outcome = candle_exit(position, candle)
        if outcome:
            proceeds, result = close_position(position, outcome[0], settings.fee_rate, settings.slippage_rate, outcome[1])
            balance += proceeds
            trade = (position.opened_at, str(stamp), "long", position.entry, result["exit"], position.quantity, result["net_pnl"], outcome[1])
            position = None

    unrealized = (float(candle.close) - position.entry) * position.quantity - position.entry_fee if position else 0.0
    realized = store.daily_realized(day)
    loss_block = daily_limit_hit(realized, unrealized, day_start, settings.daily_loss_fraction)
    if position is None and decision.action == "buy" and not loss_block:
        qty = position_size(balance, float(candle.close), decision.stop, settings.max_risk_fraction)
        qty = min(qty, balance / (float(candle.close) * (1 + settings.slippage_rate) * (1 + settings.fee_rate)))
        position, balance = open_position(balance, qty, float(candle.close), decision.stop, decision.target,
                                          settings.fee_rate, settings.slippage_rate, str(stamp))
    if not store.commit_cycle(stamp, decision.action, decision.to_dict(), balance, position, trade):
        return "Este candle já foi processado."
    if loss_block:
        return "Candle registrado; novas entradas bloqueadas pelo limite diário de perda."
    return f"Candle registrado. Decisão: {decision.action}; posição {'aberta' if position else 'fechada/ausente'}."
