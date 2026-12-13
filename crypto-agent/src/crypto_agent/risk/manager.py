def position_size(equity: float, entry: float, stop: float, max_risk_fraction: float = .005) -> float:
    if entry <= stop or equity <= 0: return 0.0
    risk_budget = equity * max_risk_fraction
    return min(risk_budget / (entry - stop), equity / entry)


def daily_limit_hit(realized: float, unrealized: float, starting_equity: float, limit_fraction: float = .02) -> bool:
    return realized + unrealized <= -starting_equity * limit_fraction
