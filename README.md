# Enlace — protótipo de salas de suporte

Protótipo de interface para explorar o fluxo de uma ferramenta de compartilhamento de tela e suporte remoto.

## Abrir como aplicativo

Instale o Node.js e, na pasta do projeto, execute:

```powershell
npm.cmd install
npm.cmd start
```

Para gerar um instalador do Windows:

```powershell
npm.cmd run dist
```

O instalador será criado dentro de `dist`. O programa abre em uma janela própria; não é necessário abrir o HTML manualmente.

O botão **Atualizar** no canto superior direito verifica as GitHub Releases, baixa uma versão nova e reinicia o aplicativo para instalá-la. Isso depende de publicar as releases no repositório `vitoraugusto041910/enlace-suporte`. O repositório precisa estar público para os participantes baixarem as versões sem autenticação.

Para lançar uma versão, aumente `version` em `package.json`, envie as mudanças ao GitHub e crie uma tag igual à versão, com `v` na frente (por exemplo, `v0.3.0`). A ação do GitHub gera e publica o instalador e os metadados necessários para o botão Atualizar. O primeiro instalador com o atualizador integrado precisa ser instalado manualmente; depois disso, o botão pode aplicar as versões seguintes.

O botão de tema, ao lado de **Atualizar**, alterna entre modo claro e escuro. A escolha fica salva neste computador.

Ao compartilhar a tela, o seletor próprio do Enlace mostra miniaturas de todos os monitores e janelas abertas. Selecione um cartão e clique em **Compartilhar**; Enter confirma a opção selecionada e Escape cancela.

No Windows, a lista combina as fontes de captura do Electron com as janelas abertas enumeradas pelo sistema. Para janelas sem miniatura de captura, o seletor usa o ícone do aplicativo.

Ao concluir o download de uma atualização no Windows, **Reiniciar e atualizar** fecha o Enlace, executa a atualização em modo silencioso e abre o aplicativo novamente.

## O que está demonstrado

- Criar uma sala e gerar um código temporário.
- Validar e inserir um código para visualizar o estado de entrada.
- Copiar o código da sala.
- Solicitar e encerrar compartilhamento de tela local via permissão do navegador.
- Explorar a interface de permissão de controle remoto.

## Limites desta versão

Este é um protótipo local, sem servidor, banco de dados ou conexão entre computadores. Salas e participantes são simulados; inserir um código não encontra outro usuário. O compartilhamento mostra a tela apenas na janela local. A opção de controle remoto demonstra o estado da interface e **não envia comandos de mouse ou teclado**. Nada é gravado.

## Próxima etapa técnica

Para uma versão multiusuário, será preciso implementar sinalização em tempo real e transporte de mídia (por exemplo, WebRTC), incluindo um serviço TURN para redes que não aceitam conexão direta. O controle remoto exige integração específica com o sistema operacional e consentimento explícito durante a sessão. Banco de dados não é obrigatório no primeiro teste com salas temporárias.
