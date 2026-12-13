from crypto_agent.execution.simulator import Position
from crypto_agent.storage.database import Store


def test_state_recovers_open_position_and_balance(tmp_path):
    store = Store(tmp_path / "state.sqlite3")
    position = Position(0.01, 100000, 99000, 102000, 1.0, "2025-01-01T00:00:00+00:00")
    assert store.commit_cycle("2025-01-01T00:00:00+00:00", "buy", {"why":"test"}, 10.0, position)
    balance, saved = store.load_state(1000.0)
    assert balance == 10.0
    assert saved["quantity"] == 0.01
    assert store.candle_processed("2025-01-01T00:00:00+00:00")
    assert not store.commit_cycle("2025-01-01T00:00:00+00:00", "buy", {}, 0.0, None)
