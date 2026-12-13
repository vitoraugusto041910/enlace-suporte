# Crypto Agent (paper trading)

Bot educacional de paper trading para BTC/USDT. Consulta candles públicos da Binance pela CCXT; não contém integração de ordens, autenticação de conta, carteira nem campos para chaves privadas. As posições e o saldo fictício são mantidos no SQLite local.

## Iniciar

```powershell
cd crypto-agent
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
streamlit run src/crypto_agent/dashboard/app.py
```

Para executar o ciclo contínuo de paper trading: `python -m crypto_agent.app`. Para abrir o dashboard: `streamlit run src/crypto_agent/dashboard/app.py`. Configure parâmetros em `config/strategy.toml`.

Backtest com dados CSV OHLCV: `python -m crypto_agent.backtesting.cli arquivo.csv`. O CSV deve conter `timestamp, open, high, low, close, volume` em ordem cronológica. Por padrão, a divisão cronológica é 70% desenvolvimento e 30% validação; o motor mede as duas partes sem otimizar parâmetros.

## Regras da primeira versão

- O candle mais recente da API é excluído por ser potencialmente ainda aberto. O bot bloqueia decisões se o dado fechado mais recente estiver atrasado por mais de 2,5 timeframes.
- Padrões de candles e estruturas são evidências, nunca sinais autônomos de entrada. Sinal requer alinhamento EMA, RSI, volume e confirmação de tendência de 15 minutos, além de ao menos uma evidência de price action.
- Risco por trade: até 0,5% do patrimônio; uma posição simultânea; sem alavancagem.
- O limite diário de 2% usa P&L realizado do dia mais P&L não realizado da posição aberta.
- Se stop e alvo forem tocados no mesmo candle, o stop é considerado primeiro.
- Taxa e slippage são configuráveis. São aproximações para simulação, não estimativas de execução real.

O backtest não garante comportamento futuro. Separe temporalmente desenvolvimento e validação e não ajuste regras olhando o conjunto de validação.
