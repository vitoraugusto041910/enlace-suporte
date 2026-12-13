# Acesso pelo celular fora de casa

O comando local (`streamlit run`) só fica acessível enquanto o computador estiver ligado. Para abrir o dashboard de qualquer rede, publique a aplicação em um serviço de hospedagem Streamlit.

## Streamlit Community Cloud

1. Um adulto responsável entra no Streamlit Community Cloud com a própria conta GitHub.
2. O repositório precisa estar no GitHub e conter as alterações deste projeto. O `requirements.txt` na raiz instala o pacote `crypto-agent` e suas dependências.
3. Crie um app e selecione o arquivo `crypto-agent/src/crypto_agent/dashboard/app.py` como entrypoint.
4. Use o link `*.streamlit.app` gerado para abrir no celular.

O Streamlit Community Cloud hospeda gratuitamente e exige conta de uma pessoa com pelo menos 18 anos. Consulte os termos atuais antes de publicar. A pessoa responsável decide se o app será público ou restrito e quem terá acesso.

## Estado dos dados

A instância hospedada roda em outro computador: ela consulta dados públicos da Binance por conta própria e usa o banco SQLite da própria instância. Ela não acessa o computador de casa nem o banco local. O estado local e o hospedado são separados; para manter o histórico da instância hospedada de forma durável, será preciso adicionar armazenamento remoto persistente antes de depender dele.

Este dashboard mostra apenas paper trading. Ele não conecta conta de corretora nem envia ordens.
