# Enlace — compartilhamento de tela local

Aplicativo desktop para salas temporárias e compartilhamento de tela entre computadores na mesma rede.

## Como conectar dois computadores

1. Abra o Enlace no computador que vai criar a sala e clique em **Criar uma sala**.
2. Na sala, copie o código e um dos endereços IP mostrados em **IP para entrar na sala**.
3. No outro computador, abra o Enlace, informe o código e o IP do anfitrião.
4. Se o Windows perguntar, permita que o Enlace se comunique em redes privadas. Os dois computadores precisam conseguir se alcançar pela rede; uma VM em modo NAT pode bloquear essa conexão.
5. Qualquer participante pode clicar em **Compartilhar minha tela**. O vídeo é enviado diretamente entre os participantes por WebRTC; o Enlace não grava a transmissão.

O primeiro protótipo aceita dois computadores por sala. O controle remoto de mouse e teclado ainda não está implementado. A sinalização local funciona na LAN e em VPNs de rede privada, como Radmin VPN. Para conectar pessoas em redes diferentes sem VPN, será necessário hospedar a sinalização na internet; algumas redes também exigem um servidor TURN para retransmitir mídia.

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