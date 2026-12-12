# Capitaly FVJ

Aplicativo pessoal para acompanhar receitas, despesas, investimentos e metas financeiras. O projeto também gera um aplicativo desktop instalável para Windows.

## Abrir e gerar o aplicativo Windows

1. Instale o [Node.js](https://nodejs.org/) se ainda não estiver instalado.
2. Abra esta pasta no VS Code e, no terminal integrado, execute `npm install`.
3. Para abrir o Capitaly durante o desenvolvimento, execute `npm start`.
4. Para gerar o instalador Windows, execute `npm run dist`. O arquivo de instalação será criado em `dist`.

Também é possível abrir `index.html` diretamente no navegador.

## Funcionalidades

- Dashboard mensal com saldo, receitas, despesas e patrimônio investido.
- Cadastro, busca, filtros e exclusão de movimentações.
- Gráfico de entradas e saídas por dia.
- Registro manual de investimentos e comparação entre valor aplicado e valor atual.
- Metas financeiras com progresso e atualização do valor guardado.
- Exportação e importação de backup JSON.
- Interface responsiva para telas menores.

## Dados e privacidade

Os dados ficam no `localStorage` do navegador e dispositivo em que o app foi aberto. Use a opção de backup regularmente; limpar os dados do navegador pode apagar suas informações. O app não se conecta a bancos ou corretoras e não fornece recomendações financeiras. Os valores dos investimentos são atualizados manualmente.
O tema claro ou escuro pode ser alternado pelo botão no topo; a preferência fica salva neste dispositivo.

## Atualizações pelo aplicativo

O botão **Atualizar** consulta as releases do canal do Capitaly, baixa uma nova versão e oferece reiniciar o aplicativo para concluir a atualização. O instalador `1.0.0` foi criado antes do atualizador e não consegue atualizar a si mesmo; instale uma vez a versão `1.0.1-capitaly` para habilitar as próximas atualizações pelo botão.

Para publicar uma versão nova, entre em `capitaly-fvj` e rode `npm version 1.0.3-capitaly --no-git-tag-version` (sempre incremente a versão). Envie esse commit para `main` e publique a tag correspondente `v1.0.3-capitaly`. O GitHub Actions gera a release de atualização separada do Enlace.

## Gráfico e posições de ativos

O dashboard inclui o widget oficial Advanced Chart do TradingView e requer conexão à internet. Na carteira, cadastre ticker B3, quantidade e preço médio de compra; o Capitaly calcula o capital aplicado e o valor total da posição usando a cotação disponível. Posições com ticker tentam atualizar ao abrir o aplicativo, a cada 12 horas e pelo botão **Atualizar cotações**.

As cotações vêm da brapi, não do TradingView. A fonte pode atrasar cerca de 30 minutos; o plano gratuito informa 1.000 requisições por mês e requer chave para ativos além de PETR4, VALE3, MGLU3 e ITUB4. A chave é salva localmente neste dispositivo e não deve ser commitada no GitHub. Consulte [limites da brapi](https://brapi.dev/faq/api-e-gratis-mesmo).
