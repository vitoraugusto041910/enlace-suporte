# Enlace — compartilhamento de tela local

Aplicativo desktop para salas temporárias e compartilhamento de tela entre computadores na mesma rede.

## Conta do aplicativo

O login e a criação de conta funcionam localmente neste computador. A senha é armazenada como um hash com salt; ela não é gravada em texto aberto. **Manter conectado** salva um token protegido pelo armazenamento seguro do Windows. A conta não é sincronizada entre computadores nem usada para autenticar participantes pela rede; cada computador precisa criar sua própria conta. Os dados ficam na pasta de dados do Enlace no perfil do usuário do Windows e permanecem após atualizar o aplicativo.

## Como conectar dois computadores

1. Abra o Enlace no computador que vai criar a sala e clique em **Criar uma sala**.
2. Na sala, copie o código e um dos endereços IP mostrados em **IP para entrar na sala**.
3. No outro computador, abra o Enlace, informe o código e o IP do anfitrião.
4. Se o Windows perguntar, permita que o Enlace se comunique em redes privadas. Os dois computadores precisam conseguir se alcançar pela rede; uma VM em modo NAT pode bloquear essa conexão.
5. Qualquer participante pode clicar em **Compartilhar minha tela**. O vídeo é enviado diretamente entre os participantes por WebRTC; o Enlace não grava a transmissão.

Atualmente, cada sala aceita até três participantes. Qualquer participante pode compartilhar a tela. O controle remoto de mouse e teclado está disponível no Windows e exige aprovação explícita da pessoa que compartilha. A sinalização local funciona na LAN e em VPNs de rede privada, como Radmin VPN. Para conectar pessoas em redes diferentes sem VPN, será necessário hospedar a sinalização na internet; algumas redes também exigem um servidor TURN para retransmitir mídia.

## Desenvolvimento

Instale o Node.js e execute:

```powershell
npm.cmd install
npm.cmd start
```

Para criar o instalador do Windows:

```powershell
npm.cmd run dist
```

O instalador fica em `dist`. O atualizador consulta as GitHub Releases do repositório `vitoraugusto041910/enlace-suporte`. Para publicar uma versão, aumente `version` em `package.json`, envie o commit e crie uma tag `v` com o mesmo número. O workflow constrói o instalador e cria uma única Release com os metadados de atualização.

## Controle remoto

Durante uma transmissão, a outra pessoa pode solicitar controle. O Enlace mostra uma confirmação do Windows no computador compartilhado; só depois de aceitar o mouse e o teclado são liberados. O controle pode alcançar o computador inteiro, inclusive aplicativos que não aparecem na janela transmitida. Use apenas com alguém de confiança e revogue pelo painel da sala quando quiser.

A permissão vale apenas enquanto a tela estiver sendo compartilhada e a sala conectada. O Windows bloqueia a interação com a tela de login e com avisos de segurança do sistema. Nesta versão, o controle remoto está disponível no Windows e usa a conexão WebRTC direta da sala.
