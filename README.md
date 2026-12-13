# Enlace — compartilhamento de tela local

Aplicativo desktop para salas temporárias e compartilhamento de tela entre participantes na mesma rede ou por uma sinalização hospedada.

## Conta do aplicativo

O login e a criação de conta funcionam localmente neste computador. A senha é armazenada como um hash com salt; ela não é gravada em texto aberto. **Manter conectado** salva um token protegido pelo armazenamento seguro do Windows. A conta não é sincronizada entre computadores nem usada para autenticar participantes pela rede; cada computador precisa criar sua própria conta. Os dados ficam na pasta de dados do Enlace no perfil do usuário do Windows e permanecem após atualizar o aplicativo.

## Como conectar participantes

1. Abra o Enlace no computador que vai criar a sala e clique em **Criar uma sala**.
2. Na sala, copie o código e um dos endereços mostrados em **IP para entrar na sala**.
3. Nos outros computadores, abra o Enlace, informe o código e o endereço do anfitrião.
4. Se o Windows perguntar, permita que o Enlace se comunique em redes privadas. Os computadores precisam conseguir se alcançar pela rede; uma VM em modo NAT pode bloquear essa conexão.
5. Qualquer participante pode clicar em **Compartilhar minha tela**. O vídeo é enviado diretamente entre os participantes por WebRTC; o Enlace não grava a transmissão.

Cada sala aceita até três participantes. Qualquer participante pode compartilhar a tela; quando houver vários transmissores, selecione a tela desejada na lista de pessoas. O perfil padrão limita a captura a 720p/30 FPS e o perfil de alta qualidade a 1080p/30 FPS para reduzir carga de CPU e rede. O áudio do sistema é enviado quando o Windows e a fonte escolhida permitem capturá-lo; quem recebe pode ativar ou silenciar o áudio separadamente do vídeo. O anfitrião pode remover participantes. O controle remoto de mouse e teclado está disponível no Windows, exige aprovação explícita e expira após 30 minutos.

Por padrão, a sinalização e o fallback usam `ws://` sem TLS e devem ficar restritos a uma LAN ou VPN confiável. Para conectar pela internet, configure um proxy reverso com certificado TLS e suporte a WebSocket apontando para a porta local `41910`; no Enlace, informe a URL pública `wss://...`. A interface indica se a conexão atual usa TLS. Não exponha a porta local sem firewall/proxy e não considere o código da sala como autenticação.

O WebRTC usa STUN por padrão. Para adicionar um servidor TURN, configure em cada computador:

```powershell
$env:ENLACE_TURN_URLS = "turn:turn.exemplo.com:3478?transport=udp,turns:turn.exemplo.com:5349"
$env:ENLACE_TURN_USERNAME = "usuario-temporario"
$env:ENLACE_TURN_CREDENTIAL = "credencial-temporaria"
npm.cmd start
```

Use credenciais temporárias fornecidas pelo serviço TURN; não grave segredos no repositório. Sem configuração TURN, o diagnóstico mostrará somente a rota ICE efetivamente negociada com STUN/conexão direta.

## Desenvolvimento

Instale o Node.js e execute:

```powershell
npm.cmd install
npm.cmd test
npm.cmd start
```

Para criar o instalador do Windows:

```powershell
npm.cmd run dist
```

O instalador fica em `dist`. O atualizador consulta as GitHub Releases do repositório `vitoraugusto041910/enlace-suporte`. Para publicar uma versão, incremente o último número de `version` em `package.json` (por exemplo, `1.12.6` para `1.12.7`), atualize também o `package-lock.json`, envie o commit e crie uma tag `v` com o mesmo número. O workflow constrói o instalador e cria uma única Release com os metadados de atualização. Toda alteração publicada deve incrementar esse número final.

## Controle remoto

Durante uma transmissão, a outra pessoa pode solicitar controle. O Enlace mostra uma confirmação do Windows no computador compartilhado; só depois de aceitar o mouse e o teclado são liberados. O controle pode alcançar o computador inteiro, inclusive aplicativos que não aparecem na janela transmitida. Use apenas com alguém de confiança e revogue pelo painel da sala quando quiser. O aplicativo recusa encaminhar Alt+F4, Ctrl+Alt+Del e Ctrl+Shift+Esc como atalhos remotos.

A permissão termina quando o compartilhamento acaba ou o canal WebRTC se desconecta e expira após 30 minutos. O Windows bloqueia a interação com a tela de login e com avisos de segurança do sistema. Nesta versão, o controle remoto está disponível no Windows e usa o canal de dados WebRTC daquele participante; a conexão pode usar TURN quando configurado.

## Capitaly FVJ

O repositório também contém o aplicativo de finanças pessoais Capitaly FVJ, em [capitaly-fvj](capitaly-fvj/). Consulte o README nessa pasta para iniciar o app ou gerar o instalador do Windows.

## Crypto Agent

O [Crypto Agent](crypto-agent/) consulta dados públicos de cripto e mantém um saldo fictício para paper trading. Não envia ordens a corretoras nem conecta contas ou carteiras.

Para preparar acesso ao dashboard pelo celular fora de casa, consulte [crypto-agent/DEPLOY.md](crypto-agent/DEPLOY.md).
