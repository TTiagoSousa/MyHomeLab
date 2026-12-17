# Instalar no Proxmox (LXC)

Um script no host do Proxmox cria um container Debian 13 e instala lá dentro tudo o que
a app precisa. Sem Docker e sem Coolify.

```
┌─────────────────────── CT (Debian 13, unprivileged) ───────────────────────┐
│                                                                             │
│   nginx :80 ──┬── /        → /var/www/myhomelab   (frontend, ficheiros)     │
│               └── /api/*   → 127.0.0.1:3000       (backend, systemd)        │
│                                    │                                        │
│                               PostgreSQL 17 (só localhost)                  │
└─────────────────────────────────────────────────────────────────────────────┘
```

| Peça | Onde |
|---|---|
| Código | `/opt/myhomelab` (clone do repo, utilizador `myhomelab`) |
| Configuração | `/etc/myhomelab/myhomelab.env` |
| Serviço | `myhomelab.service` (`node dist/src/main.js`) |
| Frontend publicado | `/var/www/myhomelab` |
| Base de dados | PostgreSQL local, base e utilizador `myhomelab` |
| Backups | `/var/backups/myhomelab`, todos os dias às 03:30 e antes de cada atualização (`…-before-update.sql.gz`), 14 dias |
| Credenciais geradas | `/root/myhomelab-credentials.txt` |
| Scripts que o root corre | `/usr/local/lib/myhomelab` (cópia do root de `deploy/proxmox`; units, cron e `myhomelab-*` apontam para lá) |
| Pedidos e estado das atualizações | `/var/lib/myhomelab-updates/requests` (do `myhomelab`) e `…/state` (do root, só leitura para a app) |

## 1. Criar e instalar

Na **Shell do host** do Proxmox (Datacenter → nó → Shell), uma linha:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/TTiagoSousa/MyHomeLab/main/deploy/proxmox/ct-create.sh)"
```

Abre um menu (em inglês, ao estilo dos community-scripts):

- **Default settings** — próximo CT livre, primeiro storage ativo, 16 GB, 2 CPUs,
  2 GB de RAM, DHCP, DNS do host, endereço `http://<IP do CT>`, branch `main`.
- **Advanced settings** — ecrã a ecrã, já preenchido com a sugestão:
  - ID e hostname (valida se o ID está livre);
  - storage do disco e dos templates, escolhidos de uma lista com o espaço livre;
  - disco, CPUs, RAM, swap;
  - bridge (lista), **DHCP ou IP estático** (IP/prefixo + gateway), VLAN opcional;
  - DNS do host ou servidores próprios;
  - arrancar com o host;
  - endereço da app: IP do container ou domínio próprio;
  - utilizador e password do admin (em branco = uma aleatória, mostrada no fim);
  - versão: `main`, `staging` ou `develop`; token só se o repo for privado (serve só para o
    clone e não fica guardado no CT).

Um valor inválido volta a ser pedido em vez de abortar. No fim aparece o ecrã **Review**
com tudo o que foi escolhido: *Create the container*, *Edit settings* ou *Cancel*.


**Utilizador inicial: `admin`, com uma password aleatória** que aparece uma única vez no fim
(fica também em `/root/myhomelab-credentials.txt` no CT, só root). Se escolheres uma, vai
para dentro do CT por um ficheiro temporário (600, apagado logo) e não pela linha de
comandos.

Sem menus (automação): `NONINTERACTIVE=1` e as variáveis que quiseres mudar — lista
no cabeçalho do `ct-create.sh`:

```bash
NONINTERACTIVE=1 STORAGE=zfs_pool NET_MODE=static IP=192.168.1.60/24 GATEWAY=192.168.1.1 APP_URL=https://myhomelab.example.com bash -c "$(curl -fsSL https://raw.githubusercontent.com/TTiagoSousa/MyHomeLab/main/deploy/proxmox/ct-create.sh)"
```

## 2. Domínio e SSL

No Nginx Proxy Manager: `myhomelab.example.com` → `http://<IP do CT>:80`, com SSL.
Liga **Websockets Support** (o estado ao vivo dos agentes usa uma ligação longa).

O `APP_URL` tem de ser o endereço por onde abres a app: é o destino do regresso do OAuth
da Google e decide se o cookie de sessão é `secure` (só com `https`). Se o mudares
depois, ajusta `FRONTEND_URL` e `GOOGLE_OAUTH_REDIRECT_URI` com o `myhomelab-config`.

## 3. Configurar integrações

Dentro do CT (`pct enter <CTID>`):

```bash
myhomelab-config
```

Abre um menu com as definições e o valor atual de cada uma (segredos mascarados):
↑/↓ escolhe, Enter abre a caixa para alterar, **Save** grava e pergunta se reinicia o
backend para aplicar. As alteradas ficam marcadas com `*`; **Quit** sai sem gravar.
A base de dados, o `JWT_SECRET` e o `TOKEN_ENCRYPTION_KEY` não aparecem no menu.
`myhomelab-config --raw` abre o ficheiro inteiro no nano.

O que normalmente falta preencher:

| Variável | Para quê |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Gmail e Google Tasks |
| `TRUSTED_PROXIES` | O IP do Nginx Proxy Manager (ou outro proxy à frente), IPs/CIDRs separados por vírgulas. Sem ele todos os pedidos parecem vir do proxy e o limite de tentativas de login bloqueia toda a gente ao mesmo tempo |
| `BACKUP_OFFSITE_DIR` | Uma pasta montada de outra máquina (NFS, SMB…) que recebe uma cópia de cada dump diário. Sem ela as cópias ficam só no CT e a app avisa os administradores |

Os valores não podem ter `"`, `$`, `` ` `` nem `\` (o ficheiro é lido como root). Os dois de
baixo também se podem passar ao instalador (`TRUSTED_PROXIES=… BACKUP_OFFSITE_DIR=…`).

A chave do assistente (Claude) e os servidores Proxmox não vão aqui: cada utilizador
põe os seus na app, em **Definições → IA** e **Definições → Servidores**. Quem já tinha
`PROXMOX_*` no ficheiro de configuração não perde nada — no primeiro arranque esses
valores passam a um servidor "Proxmox" do primeiro admin.

Na consola da Google regista o redirect URI
`<APP_URL>/api/connected-account/google/callback`.

> ⚠ **`TOKEN_ENCRYPTION_KEY` não se muda.** Cifra os tokens das contas ligadas; com
> outra chave nenhuma conta volta a abrir. O `myhomelab-config` recusa gravar uma
> alteração a essa linha.

## Depois de instalar

**A IA (Claude Code, com a subscrição).** O instalador já instala o `claude`, na versão fixada em
`deploy/proxmox/claude-code.version` (para subir, muda-se esse ficheiro). Falta a sessão,
uma de duas:

```bash
# no CT, como o utilizador do serviço (abre um link para aprovar no browser)
runuser -u myhomelab -- env HOME=/var/lib/myhomelab claude auth login
```

ou, num PC com browser, `claude setup-token` e cola o token na app em Definições → IA.
Depois, em Definições → IA, **Verificar** tem de mostrar "Ligado".

Entra na app e abre a página **Ajuda** (no menu): tem os guias passo a passo para cada
integração — chave do Claude, Google (Gmail e Tasks, incluindo a configuração na Google
Cloud), Telegram, servidores Proxmox, serviços vigiados, AdGuard Home, Home Assistant e Nextcloud.

## 4. Atualizar

**Pela app (admin):** página **Admin** → card **Versão** → *Atualizar para vX.Y.Z*, ou
*Ver versões* para a lista com as notas de cada release e escolher qualquer versão mais
recente. Saltar versões é seguro (as migrações aplicam-se todas); voltar para trás não é
permitido. A janela mostra o progresso e recarrega a página no fim.

> **Atenção: a atualização para a v2.0.0 (ou por cima dela) apaga os dados.** A migração
> `fresh_start` esvazia todas as tabelas menos os utilizadores, as chaves de IA e os tipos de
> exercício. O Jarvis (CEO) e o projeto das atualizações voltam a ser criados no primeiro uso
> (a restante equipa monta-se no Workflow); apps ligadas, servidores, Gmail, regras, backups e saúde
> ficam por pôr outra vez. Se precisares do que havia, está no dump
> `/var/backups/myhomelab/myhomelab-<data>-before-update.sql.gz` dessa atualização (14 dias) —
> guarda uma cópia antes de atualizar.

**Pela consola (dentro do CT):**

```bash
myhomelab-update             # a última release (tag vX.Y.Z)
myhomelab-update v1.4.0      # uma release específica
myhomelab-update develop     # um branch (testes)
FORCE=1 myhomelab-update     # recompilar mesmo sem nada novo
```

Os passos, por ordem:

1. **fetch** na cópia do repositório do root (`/var/lib/myhomelab-updates/repo.git`), escolha
   da versão lá, verificação da assinatura da tag (com `/etc/myhomelab/allowed_signers`) e
   checkout desse commit no repo da app;
2. **space**: pelo menos 1,5 GB livres no disco da app e 300 MB no dos backups;
3. **node**: o Node na versão principal do `.nvmrc` e na última correção dela;
4. **build**: o build que está a correr (`node_modules`, `dist`, cliente do Prisma) é posto de
   lado em `/opt/myhomelab/.previous-build` (um `mv`, não uma cópia) e só depois vêm o `npm ci`
   e o build — o backend continua a correr entretanto; o Claude Code na versão fixada;
5. **stop**: o backend para (daqui em diante nada escreve na base de dados);
6. **dump**: `/var/backups/myhomelab/myhomelab-<data>-before-update.sql.gz` (`pg_dump --clean`,
   permissões 600; apagado com os do cron ao fim de 14 dias);
7. **migrate**, **configure** (units, nginx, cron, `/usr/local/lib/myhomelab`), **restart**;
8. **publish**: o frontend novo só entra depois do restart. Os ficheiros de `/assets` da versão
   anterior ficam (quem tem a página aberta continua a navegar); saem na atualização seguinte.

**Se um passo falhar, volta sozinho à versão anterior** e a app continua a funcionar: se as
migrações já tinham começado, `restore_db` carrega o dump numa base à parte
(`myhomelab_restoring`) e só no fim troca as duas pelo nome — se o dump não carregar, a base
fica como estava e o backend volta a arrancar em vez de ficar parado; depois o checkout do
commit anterior e o build guardado volta ao lugar (**sem rede nem compilar**; só compila se não
se souber de que commit era o build em disco), as units, o nginx, o cron e
`/usr/local/lib/myhomelab` voltam a ser os de antes, restart e o frontend anterior.

Como o botão funciona: o backend corre sem privilégios e só escreve
`/var/lib/myhomelab-updates/requests/request` com a versão; a unit `myhomelab-updater.path`
(root) vê o ficheiro e corre `/usr/local/lib/myhomelab/update.sh --from-request`, que lê o
pedido como o utilizador da app e escreve o progresso em `state/status.json` e o output em
`state/update.log`. Logs: `journalctl -u myhomelab-updater`. O script apaga sempre o pedido
(mesmo com outra atualização ou reposição a correr), e um cron de 10 em 10 minutos volta a ligar
as units `.path` se o systemd as tiver travado (`trigger-limit-hit`). Um pedido parado há mais
de 15 minutos aparece na app como "o atualizador ainda não pegou no pedido".

### Segurança do CT

- **O root nunca corre ficheiros que o `myhomelab` possa alterar.** O repo em `/opt/myhomelab`
  é do `myhomelab` (o `npm ci` e o backend correm como ele), por isso o root não corre os
  scripts de lá: o `install.sh` e cada atualização copiam `lib.sh`, `update.sh`, `restore.sh`,
  `backup.sh` e `config.sh` para `/usr/local/lib/myhomelab` (root:root, 755/644), e as units,
  o cron e `/usr/bin/myhomelab-*` apontam para essa cópia. O `backup-tool.js` (repor um backup)
  corre como `myhomelab`, e as chaves do backup voltam ao `.env` pelo `restore.sh`, só as
  conhecidas e sem caracteres que a shell expanda.
- **A versão vem de uma cópia do repositório só do root.** O `myhomelab` pode mudar o
  `remote.origin.url` do repo dele, criar uma tag `v99.0.0` ou trocar um script entre o
  checkout e a cópia; por isso a atualização faz o fetch (só `https`) para
  `/var/lib/myhomelab-updates/repo.git` (root), escolhe lá a versão e o commit, verifica a
  assinatura, passa esse commit ao repo da app e tira os scripts do root **dessa cópia**
  (`git show <commit>:deploy/proxmox/…`). Numa instalação antiga a cópia é criada na primeira
  atualização a partir do origin de então (ou de `MYHOMELAB_REPO_URL`).
- **Tags assinadas.** Com o ficheiro `/etc/myhomelab/allowed_signers` (formato do
  `ssh-keygen`, uma linha `email namespaces="git" ssh-ed25519 AAAA…` por chave), só se instalam
  tags assinadas por uma dessas chaves; sem ele, a atualização só avisa. O
  `npm run release -- --push` assina a tag (`git tag -s`) quando o git tem `user.signingkey`.
- **O ficheiro de ambiente não é executado.** O `load_env` lê `/etc/myhomelab/myhomelab.env`
  linha a linha (como o `EnvironmentFile` do systemd), sem `source`: um valor com `$(…)` fica
  texto. O `myhomelab-config` recusa `"`, `$`, `` ` `` e `\`.
- **Pastas das atualizações separadas.** `/var/lib/myhomelab-updates` é do root;
  `requests/` (myhomelab, 750) só leva os pedidos, `state/` (root:myhomelab, 750) leva o
  estado, os logs e o cadeado, escritos com `mktemp` na própria pasta e `mv`. O root lê os
  pedidos como o `myhomelab` e só se forem ficheiros normais (não symlinks).
- **Cabeçalhos do nginx.** `/etc/nginx/snippets/myhomelab-headers.conf` (`nosniff`,
  `X-Frame-Options: SAMEORIGIN`, `frame-ancestors 'self'`, `Referrer-Policy:
  strict-origin-when-cross-origin`), incluído no `server` e em cada `location` com
  `add_header` próprio; `server_tokens off`.

Instalações antigas: a primeira atualização para uma versão com esta estrutura ainda arranca
pelo `update.sh` antigo (do repo), que corre o novo a seguir ao checkout; o novo cria as
pastas, copia-se para uma pasta do root e continua de lá. Durante essa atualização o estado
aparece também na pasta antiga (escrito como `myhomelab`), para o backend antigo o mostrar; no
fim a pasta antiga `/var/lib/myhomelab/updates` é apagada. Se falhar, o rollback deixa tudo
como estava (incluindo a estrutura antiga).

## Releases

Uma release é uma tag `vX.Y.Z` anotada no `main`. As notas ficam em
`releases/<versão>/{en,pt-PT,es}.md` e a app mostra as da língua escolhida (inglês como
recurso, depois a mensagem da tag). Para lançar, no `main` atualizado:

```bash
npm run release -- --dry-run   # vê a versão e as notas
npm run release -- --prepare   # escreve releases/<versão>/en.md a partir dos commits
# escrever pt-PT.md e es.md ao lado, commit no main
npm run release -- --push      # cria a tag (mensagem = en.md, assinada com user.signingkey) e envia-a
```

Se o envio da tag falhar, a tag local é apagada (pode correr-se o `--push` outra vez). O
`--version X.Y.Z` só aceita uma versão acima da última release. O APK sai do código da tag:
`npm run release:android -- vX.Y.Z` recusa compilar se o `HEAD` não for essa tag (faz
`git switch --detach vX.Y.Z` antes) e só apaga o APK antigo da release depois de o novo estar
enviado.

A versão sobe pelos commits desde a última release: `feat` → minor, `fix`/`perf`/
`refactor` → patch, `!` ou `BREAKING CHANGE` → major. As notas agrupam-se em
*Features*, *Fixes* e *Improvements* (os `chore`/`docs`/`ci` ficam de fora).
`--title "…"` põe uma frase por cima das notas; `--notes ficheiro.md` usa notas escritas
à mão.

## 5. Manutenção

```bash
journalctl -u myhomelab -f          # logs do backend
systemctl status myhomelab nginx postgresql
/usr/local/lib/myhomelab/backup.sh                 # backup agora
/usr/local/lib/myhomelab/backup.sh --verify        # backup agora e teste de reposição
gunzip -c /var/backups/myhomelab/<ficheiro>.sql.gz | runuser -u postgres -- psql -d myhomelab   # repor
```

O backup do Proxmox (vzdump) apanha o container inteiro, mas um snapshot com o Postgres
a correr nem sempre é consistente — o dump diário é o que garante a base de dados.

O dump diário (03:30, cron) espera que acabe uma atualização ou reposição em curso (o mesmo
cadeado), não deixa `.tmp` para trás se o disco encher e, com `BACKUP_OFFSITE_DIR`, copia o dump
para essa pasta (tem de ser um ponto de montagem). **Ao domingo é reposto numa base à parte**
(`myhomelab_verify`), confirma-se que tem utilizadores e a base é apagada. O resultado fica em
`/var/lib/myhomelab-updates/state/backup-status.json`; o backend lê-o de 30 em 30 minutos e
avisa os administradores (notificações) quando o último falhou, tem mais de 36 horas ou não
tem cópia fora do CT. **Admin → Estado** (`GET /api/system/health`) mostra a base de dados, as
migrações aplicadas, o último backup, o disco e o Claude Code; `GET /api/healthz` (público) só
diz se o backend e a base de dados respondem, para um monitor externo.

### Backup completo do MyHomeLab

Em **Admin → Backup** define-se a password dos backups e cria-se um backup completo
(`myhomelab-<data>.zip`, com password): abre como uma pasta com uma subpasta por área
(agentes, documentos, projetos, tarefas, apps ligadas, IA, …) e as chaves que leem os logins
guardados. Descarrega-se, ou agenda-se para o Nextcloud ou para uma pasta do próprio CT
(destino "Neste servidor"). Repõe-se pela app (Admin → Backup → Repor um backup) ou aqui:

```bash
myhomelab-restore /root/myhomelab-2026-11-17_030000.zip   # pede a password e RESTORE
myhomelab-restore <backup.zip> --active                     # o mesmo, sem ficar em espera
```

A instância reposta arranca **em espera**: nada corre sozinho (workflows, disparos, regras do
email, sincronizações, backups…) até a ativares em Admin → Instância. Assim um espelho ligado
ao mesmo tempo que o original não faz tudo a dobrar.

Para passar para um CT novo: instala-o (`ct-create.sh`) e corre o `myhomelab-restore` com o
backup. Antes de repor guarda-se um dump da base de dados atual; se algo falhar, volta a ele.

## Utilizadores

O instalador cria o primeiro utilizador (ADMIN, por omissão `admin` com uma password aleatória). A partir daí o registo público está
fechado: as contas novas criam-se no painel de Admin da app.

## Reinstalar por cima

`bash /opt/myhomelab/deploy/proxmox/install.sh` dentro do CT pode correr outra vez: a
configuração, os segredos e a base de dados que já existem ficam como estão. Com dados, antes
das migrações grava um dump (`…-before-install.sql.gz`) e, se as migrações falharem, a base
volta a ele. Se o `/etc/myhomelab/myhomelab.env` tiver desaparecido, o ficheiro novo leva uma
password nova da base de dados, que passa também a ser a do role `myhomelab`.

Depois de repor um backup, as linhas `Database:` e `TOKEN_ENCRYPTION_KEY:` de
`/root/myhomelab-credentials.txt` passam a ter os valores repostos.
