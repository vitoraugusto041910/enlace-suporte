import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path: sys.path.insert(0, str(ROOT))
import streamlit as st
import plotly.express as px
from crypto_agent.config import load_settings
from crypto_agent.market.client import fetch_ohlcv, is_fresh
from crypto_agent.strategy.rules import evaluate
from crypto_agent.storage.database import Store
from crypto_agent.execution.paper_engine import process_latest


st.set_page_config(page_title="Crypto Agent · Paper", layout="wide")
st.title("Crypto Agent · Paper Trading")
cfg = load_settings(ROOT / "config" / "strategy.toml")
st.caption(f"Dados públicos da {cfg.exchange.title()} · operações simuladas · nenhuma ordem real")
store = Store(ROOT / cfg.database_path)
try:
    primary = fetch_ohlcv(cfg.symbol, cfg.timeframe, exchange_id=cfg.exchange)
    confirm = fetch_ohlcv(cfg.symbol, cfg.confirmation_timeframe, exchange_id=cfg.exchange)
except Exception as exc:
    st.error(f"Falha ao consultar dados públicos: {exc}")
    st.stop()
if not is_fresh(primary, cfg.timeframe, cfg.max_data_age_intervals) or not is_fresh(confirm, cfg.confirmation_timeframe, cfg.max_data_age_intervals):
    st.warning("Dados fechados desatualizados; nenhuma decisão pode ser tomada.")
    st.stop()
decision = evaluate(primary, confirm, cfg.volume_window, cfg.atr_stop_multiple, cfg.reward_risk)
balance, position = store.load_state(cfg.initial_balance)
col1, col2, col3 = st.columns(3)
col1.metric("Saldo simulado", f"${balance:,.2f}")
col2.metric("Sinal", decision.action.upper())
col3.metric("Fechamento BTC", f"${primary.close.iloc[-1]:,.2f}")
if position:
    st.info(f"Posição aberta: {position['quantity']:.6f} BTC · entrada ${position['entry']:,.2f} · stop ${position['stop']:,.2f} · objetivo ${position['target']:,.2f}")
st.subheader("Condições avaliadas")
st.json(decision.to_dict())
st.plotly_chart(px.line(primary.tail(120), x="timestamp", y="close", title="BTC/USDT · candles fechados"), use_container_width=True)
if st.button("Processar último candle fechado"):
    st.info(process_latest(store, primary, confirm, cfg))
    st.rerun()
trades = store.trades()
st.subheader("Operações simuladas")
if trades:
    closed_pnl = sum(row[6] for row in trades)
    wins = sum(row[6] > 0 for row in trades)
    m1, m2, m3 = st.columns(3)
    m1.metric("P&L realizado", f"${closed_pnl:,.2f}")
    m2.metric("Operações encerradas", len(trades))
    m3.metric("Taxa de acerto", f"{wins / len(trades):.1%}")
    st.dataframe(trades, use_container_width=True)
else:
    st.info("Ainda não há operações simuladas registradas.")
