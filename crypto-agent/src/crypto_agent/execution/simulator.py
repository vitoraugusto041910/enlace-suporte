from dataclasses import dataclass


@dataclass
class Position:
    quantity: float
    entry: float
    stop: float
    target: float
    entry_fee: float
    opened_at: str


def fill_price(price: float, side: str, slippage: float) -> float:
    return price * (1 + slippage if side == "buy" else 1 - slippage)


def open_position(balance: float, quantity: float, price: float, stop: float, target: float,
                  fee_rate: float, slippage_rate: float, timestamp: str) -> tuple[Position | None, float]:
    executed = fill_price(price, "buy", slippage_rate)
    cost = executed * quantity
    fee = cost * fee_rate
    if quantity <= 0 or cost + fee > balance: return None, balance
    return Position(quantity, executed, stop, target, fee, timestamp), balance - cost - fee


def close_position(position: Position, price: float, fee_rate: float, slippage_rate: float,
                   reason: str) -> tuple[float, dict]:
    executed = fill_price(price, "sell", slippage_rate)
    gross = (executed - position.entry) * position.quantity
    fee = executed * position.quantity * fee_rate
    net = gross - fee - position.entry_fee
    return executed * position.quantity - fee, {"exit": executed, "gross_pnl": gross, "net_pnl": net, "fee": fee, "reason": reason}


def candle_exit(position: Position, candle) -> tuple[float, str] | None:
    stop_hit = float(candle.low) <= position.stop
    target_hit = float(candle.high) >= position.target
    if stop_hit: return position.stop, "stop"  # conservatively stop wins if both levels traded
    if target_hit: return position.target, "target"
    return None
