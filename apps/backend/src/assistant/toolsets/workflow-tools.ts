import { AgentTool } from '../claude-agent.client';
import { AgentContext } from '../agents/agent-context';
import { userWroteThisTurn } from 'src/agent/helpers/userIsSpeaking';
import { lisbonLabel } from 'src/agent-schedule/helpers/nextRunAt';
import { Workflow } from 'src/generated/prisma/client/client';
import { WorkflowInput } from 'src/workflow/workflow.service';
import {
  NODE_LABELS,
  WorkflowEdge,
  WorkflowNode,
} from 'src/workflow/workflow.types';

const WORKFLOW = {
  type: 'string' as const,
  description: 'O workflow: o id (de workflow_list) ou o nome.',
};

const RUN = {
  type: 'string' as const,
  description: 'O id da execução (de workflow_runs).',
};

const DATA = {
  type: 'object' as const,
  description:
    'Os dados com que o "Quando" começa: ficam em {{quando.data}} e nos campos de cima ({{quando.<campo>}}).',
};

const NODES_HELP = [
  'Os nós (nodes): [{ id, type, name, note?, config }]. id curto e único, só letras, números, "_" e "-" (ex.: "ler"); o primeiro é sempre um, e só um, "trigger". Tipos e config:',
  '- trigger (Quando): { mode: "manual" | "interval" | "schedule" | "gmail" | "github" | "called" | "column" } — column ("Quando uma tarefa entra numa coluna"): { projectId, stateId } (corre quando uma tarefa é criada ou movida para essa coluna, menos pelo próprio workflow; se já houver uma execução dele em fila não cria outra; dá taskId, projectId, stateId); interval: { everyMinutes: 5–1440 }; schedule: { repeat: "DAILY" | "WEEKLY" | "MONTHLY" | "ONCE", time: "HH:mm" (Lisboa), weekday: 1–7, monthDay: 1–31, runAt: ISO, maxLateMinutes?: atraso máximo em min se o MyHomeLab estava parado à hora (por omissão 30; 0 = corre sempre, à hora que for; "Uma vez" corre sempre) }; gmail ("Email novo"): { accountIds?: [], query?: pesquisa do Gmail (ex.: "from:banco"), pollMinutes?: 1–60, batch?: true = uma execução com todos os emails novos (dá emails, count, text), skipOwn?: false para não ignorar os emails da própria conta }; github ("Issue nova no GitHub"): { accountId?: a conta GitHub (vazio se só houver uma), repo: "dono/nome", labels?: etiquetas separadas por vírgulas (só as issues com todas), pollMinutes?: 1–60 } (uma execução por cada issue nova; da primeira vez só marca as que já lá estão; dá number, title, body, url, labels, author, repo, createdAt e issue); called: só corre quando outro workflow o chama (ou à mão). Dá date, time e, no gmail, o email (id, accountId, from, subject, snippet, email, text). Com dados de entrada (correr com dados, chamado por outro, workflow de erro) dá-os em data e nos campos de cima.',
  '- gmail (sem IA): { operation, accountIds?: [ids das contas Gmail (workflow_ids); vazio = todas] }. Operações: message.getMany { scope: "today" | "unread" | "inbox" | "query", query?, max?, full? } (dá count, emails, text) · message.get { messages } · message.send { to, cc?, subject, text } · message.reply { messages, text } · draft.create { to, subject, text } · message.addLabel / message.removeLabel { messages, label: "Pai/Filho" } · message.markRead · message.markUnread · message.archive · message.star · message.trash { messages } · message.sendAndWait { to, cc?, subject, text, waitHours?: 1–720 (por omissão 24) } — envia e espera: saídas "respondeu" (dá reply e email com a resposta) e "semResposta" (passou o prazo) · thread.getMany { scope, query?, max? } (dá count, threads, text) · thread.get { messages } (a conversa toda: messages, text) · thread.reply { messages, text } (responde à última mensagem da conversa) · thread.addLabel / thread.removeLabel { messages, label } · thread.trash / thread.untrash { messages } (as conversas dos emails dados) · draft.getMany { max? } (dá count, drafts, text) · draft.get / draft.delete { drafts: "{{rascunho.draftId}}" ou "{{ver.drafts}}" } · label.getMany · label.get { label } (quantos emails tem) · label.create { label } · label.delete { label } (os emails ficam) · rules.run (correr as regras) · rules.doc { docLayout?: "perAccount" (por omissão: um documento "Regras do Gmail" por conta, em <pasta>/<email>) | "single" (um só documento "Regras do Gmail" com uma secção por conta, em <pasta>) | "perRule" (um documento por regra, com o nome da regra, em <pasta>/<email>), docSectionId?: id de uma pasta dos Documentos (docs_layout mostra as pastas com o id; vazio = Apps/Gmail) } (escreve as regras nos documentos; dá written). Apagar emails ou conversas de vez não existe (usa o lixo). "messages" é uma ficha com os emails: "{{quando.email}}" (o do gatilho), "{{ler.emails}}" (os de um Ler emails) ou "{{cada.item}}" (numa volta); texto solto que não seja ids é recusado. Envios: no máximo settings.maxSendsPerDay por dia (por omissão 30).',
  '- ai (IA rápida, sem ferramentas — barata): { task: "text" | "classify" | "extract", prompt?, docIds?, input?: o que analisar ("{{quando.text}}") }. text: { question?: pergunta sim/não } → dá text e decision ("sim" | "nao"). classify: { categories: [{ port, name, description }] } → uma saída por categoria (o port, curto e fixo, ex.: "c1") mais "outro"; dá category. extract: { fields: [{ name, description }] } → dá cada campo.',
  '- agent (um agente da equipa, com as ferramentas, os docs e a memória dele — só quando o passo tem de agir): { agentKey?, prompt, docIds?, question?, tools?: [só estas ferramentas do agente; vazio = todas; com tools não delega], model?: "OPUS" | "SONNET" } — dá text e decision. As regras (limites, horas, verificações) ficam em passos à parte (if, filter), não no prompt.',
  '- if (Se, sem IA): { value: "{{no.campo}}", op: equals | not_equals | contains | not_contains | gt | gte | lt | lte | empty | not_empty, compare } — saídas "sim" e "nao". "empty" é texto vazio, [] ou {} (um 0 não é vazio: usa equals 0).',
  '- switch (Escolher caminho, sem IA): { value, cases: [{ port, name, op, compare }] } — uma saída por caso (o port) mais "outro".',
  '- filter (Filtrar, sem IA): { items: "{{ler.emails}}", field: "from" | "subject" | … , op, compare } — saídas "out" (sobrou algum) e "vazio"; dá items, count, text.',
  '- forEach (Para cada): { items: "{{ler.emails}}", max?: 1–100, concurrency?: 1–10 (voltas ao mesmo tempo, por omissão 2) } — a saída "item" corre os passos ligados uma vez por item, cada volta na sua execução (lá dentro: {{<id>.item}}, {{<id>.index}}, {{<id>.count}}); a saída "out" só segue quando todas as voltas acabaram e dá results (o que o último passo de cada volta deu, pela ordem), failed e count. Um passo não pode estar ligado às duas saídas e não há "Para cada" dentro de outro.',
  '- set (Definir valores, sem IA): { fields: [{ name, value }] } — dá cada campo com as fichas trocadas; um value que é só uma ficha fica com o valor tal e qual (uma lista continua lista).',
  '- proxmox (sem IA): { operation: "disks.list" { serverIds?: [], serverId?: "{{cada.item.serverId}}", vmids?: "101, 102" } (dá disks [{ serverId, server, node, kind: ct|vm, vmid, name, target, disk, sizeGb, usedGb, freeGb, usage (%), storage, storageFreeGb }], maxUsage, count, text) | "disks.check" { serverIds?: [], notify?: true } (a saúde dos discos físicos, pools ZFS e storage cheio; com notify abre um aviso por problema e fecha-o quando passa — é o único sítio que avisa dos discos; dá count, problems, warnings, alerts [{ server, subject, level: problem|warning, title, message }], failed, text) | "disk.grow" { target: "{{cada.item}}" (um item do disks.list), growGb: 1–50 } (recusa se o storage ficar com menos de 5 GB; numa VM falta alargar a partição lá dentro) | "updates.list" { serverIds?: [], kinds?: ["version" | "packages"] } (só o host, cada tipo a sua atualização: version = a versão nova do Proxmox VE, packages = os pacotes do sistema sem o Proxmox VE (kernel e Debian); vazio = os dois; dá count, pending = as por abrir, servers [{ serverId, server, pve, packages, version, packagesUpdate, list }], text) | "updates.open" { serverIds?: [], kinds?: [] } (põe a versão e/ou os pacotes em Espera por estudo no projeto do servidor, cada um na sua tarefa; dá opened, updates [{ kind, task }], tasks). Um servidor só (serverId: id, ou vazio com um só servidor): "nodes.list", "version.get", "tasks.list" (dá backupRunning), "storage.list" (storages com usage e freeGb), "physicalDisks.list" (saúde SMART, failing), "zfs.list" (degraded), "guests.list" { search?, status?: "running" | "stopped" } (CTs e VMs sem modelos), e com target (o número, ex.: 101, ou o nome): "guest.status", "guest.config", "guest.manualStop" (desligado manualmente? saídas sim · nao: sim quando o CT/VM está parado e a última paragem foi pedida por uma pessoa no Proxmox; nao se está ligado, caiu, foi parado por um token da API, não tem target ou não deu para ler; dá manual, reason, user, when), "guest.start" | "guest.shutdown" | "guest.reboot" | "guest.stop" (espera pela tarefa), "snapshots.list" (dá latest), "snapshot.create" { snapshot: nome (letra primeiro; letras, números, _ e -), description? }, "snapshot.delete" { snapshot }, "guest.backup" { storage? } (vzdump em modo snapshot). As que mudam (ligar, desligar, snapshots, backup, aumentar, abrir) não correm num teste simulado. }.',
  '- homeassistant (sem IA; accountId? = o HA, vazio se só houver um; os campos aceitam {{…}}): { operation: "states.list" { domain?, search? } (count, entities, text) | "state.get" { entityId } (state, attributes) | "history.get" { entityId (uma ou várias), hours?: 24 } (points) | "logbook.get" { entityId?, hours? } (entries) | "statistics.get" { entityId, hours?, period?: hour|5minute|day|week|month } (statistics) | "template.render" { template } (text) | "calendar.events" { entityId, days?: 7 } (events) | "camera.snapshot" { entityId } (image em data URL até 2 MB) | "services.list" { domain? } | "service.call" { service: "light.turn_on", entityId?, data?: JSON, returnResponse? } (muda) | "event.fire" { eventType, data? } (muda) | "config.get" | "config.save" { config: JSON } (muda) | "config.delete" (muda) { kind: automation|script|scene, configId } | "config.check" (valid, errors) | "registries.list" { which: entities|devices|areas } | "entity.update" { entityId, changes: JSON } (muda) | "device.update" { deviceId, changes } (muda) | "dashboard.get" { urlPath? } | "info.get" | "user.current" | "systemLog.list" | "errorLog.get" | "updates.list" { groups?: [system|addons|hacs|firmware|other] } (count, pending, updates) | "updates.open" { groups? } (abre as novas em Espera por estudo; system leva o Core; muda) | "addons.list" | "addon.info" { slug } | "addon.logs" { slug } | "host.info" | "backups.list" (backups, latest) | "backupAgents.list" | "backup.generate" (muda) | "backup.delete" { backupId } (muda) | "backup.restore" { backupId, agentId } (repõe e reinicia o HA; muda) }.',
  '- opengym (sem IA; accountId? = o openGym, vazio se só houver um; os campos aceitam {{…}}): { operation: "health.get" (ok, users, writable) | "profile.get" (name, unit, routines, workouts, lastWorkout, version) | "routines.list" (count, routines, text) | "week.get" (days, today, text) | "workouts.list" { days?: 30 } (count, last, workouts, text) | "exercises.search" { search, bodyPart?, max?: 20 } (count, exercises com id, text) | "routine.create" { name, emoji?, exercises: JSON [{ id, sets, reps, weight?, rest_sec?, seconds?, minutes? }], weekDays?: "1, 4" } (muda) | "routine.delete" { routine: id ou nome } (muda) | "week.schedule" { weekDays: "1, 4" (0 = domingo), routine (id ou nome; vazio = descanso) } (muda) | "updates.list" (pending, installed, latest, text) | "updates.open" (abre a versão nova em Espera por estudo; muda) }.',
  '- trek (sem IA; accountId? = o TREK, vazio se só houver um; os campos aceitam {{…}}): { operation: "health.get" (version, registrationOpen, timezone, mcp) | "trips.list" (text: o list_trips do MCP) | "tool.read" { tool: uma ferramenta de leitura do MCP do TREK, arguments?: JSON } (text; as que mudam são recusadas) | "backups.list" (count, last, backups, text) | "backup.create" (muda) | "updates.list" (pending, installed, latest, text) | "updates.open" (abre a versão nova em Espera por estudo; muda) }.',
  '- adguard (sem IA; accountId? = o AdGuard, vazio se só houver um): { operation: "status.get" (version, running, protection) | "filters.list" (filtering, blocklists, allowlists [{ name, url, enabled, rules, lastUpdated }], text) | "blocklists.refresh" (descarrega já as listas de bloqueio ligadas; dá updated; muda) | "allowlists.refresh" (o mesmo nas de permissão; muda) | "updates.list" (pending, installed, latest, text) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Modelos: adguard-blocklists e adguard-allowlists (todos os dias).',
  '- nextcloud (sem IA; accountId? = o Nextcloud, vazio se só houver um; as apps só se veem com uma conta admin): { operation: "status.get" (version, maintenance, needsDbUpgrade, user, admin) | "apps.list" (count, withUpdates, apps [{ id, name, installed, latest, update }], text) | "updates.list" { groups?: ["server" | "apps"] } (pending, installed, latest, updates [{ group, id, title, installed, latest }] — o Nextcloud e cada app à parte, note, text) | "updates.open" { groups? } (abre as versões novas em Espera por estudo, o servidor e cada app na sua tarefa; muda) }. Instalar é do fluxo das atualizações (occ na máquina do Nextcloud, com snapshot): modelos nextcloud-install e nextcloud-apps-install.',
  '- forgejo (sem IA; accountId? = o Forgejo, vazio se só houver um): { operation: "status.get" (version, user, admin) | "updates.list" (pending, installed, latest, text — a mesma fonte do "Ver atualizações" da app: a API do Forgejo e as releases no Codeberg) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Instalar é do fluxo das atualizações (na máquina do Forgejo, com snapshot): modelo forgejo-install.',
  '- dispatcharr (sem IA; accountId? = o Dispatcharr, vazio se só houver um): { operation: "status.get" (version, user, admin, channels) | "updates.list" (pending, installed, latest, text — a mesma fonte do "Ver atualizações" da app: o /api/core/version/ do Dispatcharr e as releases no GitHub) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Instalar é do fluxo das atualizações (docker compose na máquina do Dispatcharr, com snapshot): modelo dispatcharr-install.',
  '- gametracker (sem IA; accountId? = o GamesTracker, vazio se só houver um): { operation: "status.get" (version, user, admin, games) | "updates.list" (pending, installed, latest, text — a mesma fonte do "Ver atualizações" da app: o /api/health do GamesTracker e as releases no GitHub) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Instalar é do fluxo das atualizações (na máquina do GamesTracker, com snapshot): modelo gametracker-install.',
  '- immich (sem IA; accountId? = o Immich, vazio se só houver um): { operation: "status.get" (version, user, admin, photos, videos) | "updates.list" (pending, installed, latest, text — a mesma fonte do "Ver atualizações" da app: o /api/server/version do Immich e as releases no GitHub) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Instalar é do fluxo das atualizações (docker compose na máquina do Immich, com snapshot): modelo immich-install.',
  '- clickhouse (sem IA; accountId? = o ClickHouse, vazio se só houver um): { operation: "status.get" (version, user, databases) | "databases.list" (count, databases [{ name, engine, tables, rows, bytes }], names; sem as do sistema) | "databases.ping" { databases?: [] (vazio = todas as criadas) } (cada base tem de existir e responder; dá total, downCount, down, ok, items, text; cada item com key, name, server, accountId, latencyMs, tables, error, title — para Se → Para cada {{x.down}} → Notificar / Tarefas, como o Ping) | "updates.list" (pending, installed, latest, text — a correção mais recente da linha instalada, a mesma fonte do "Ver atualizações" da app) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Instalar é do fluxo das atualizações: modelo clickhouse-install.',
  '- nginx (Nginx Proxy Manager, sem IA; accountId? = o NPM, vazio se só houver um): { operation: "status.get" (version, user, admin, proxyHosts, certificates, expiringCertificates, expiring [{ name, expiresOn }] — os que acabam em 14 dias) | "updates.list" (pending, installed, latest, text — a mesma fonte do "Ver atualizações" da app: o /api/ do NPM e as releases no GitHub) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Instalar é do fluxo das atualizações: modelo nginx-install.',
  '- coolify (sem IA; accountId? = o Coolify, vazio se só houver um): { operation: "status.get" (version, servers, resources, running, downCount, down) | "resources.list" (total, downCount, down, ok, items [{ key, uuid, name, type, status, url, up, title }], text — o estado das aplicações, serviços e bases de dados; para Se → Para cada → Notificar/Tarefas) | "updates.list" (pending, installed, latest, text — a mesma fonte do "Ver atualizações" da app) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Instalar é do fluxo das atualizações: modelo coolify-install.',
  '- pbs (Proxmox Backup Server, sem IA; accountId? = o PBS, vazio se só houver um): { operation: "status.get" { fullPercent?: 85 } (version, uptime, datastores, fullCount, full) | "datastores.list" { fullPercent?: 85 } (total, fullCount, full, ok, items [{ key, name, usedGb, totalGb, availGb, percent, error, full, title }], text — os datastores quase cheios ou com erro; para Se → Para cada → Notificar/Tarefas) | "updates.list" (pending, installed, latest, text — a mesma fonte do "Ver atualizações" da app: o apt público da Proxmox, na mesma major) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Se o PBS está de pé vê-se no ping (modo servidor, com o PBS em Onde corre). Instalar é do fluxo das atualizações: modelo pbs-install.',
  '- frigate (NVR, sem IA; accountId? = o Frigate, vazio se só houver um): { operation: "status.get" (version, cameras, stopped (as câmaras sem imagem), detectors, uptimeSeconds) | "updates.list" (pending, installed, latest, text — a mesma fonte do "Ver atualizações" da app: o /api/version do Frigate e as releases no GitHub) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Instalar é do fluxo das atualizações (a imagem do contentor na máquina do Frigate, com snapshot): modelo frigate-install.',
  '- mediaapp (Filmes e séries, sem IA: o Radarr, o Sonarr, o Prowlarr, o Bazarr ou o qBittorrent ligados em Apps ligadas; app = "RADARR" | "SONARR" | "PROWLARR" | "BAZARR" | "QBITTORRENT"; accountId? = a conta, vazio se só houver uma dessa app): { operation: "status.get" (app, version, loggedIn (a chave ou o login da WebUI ainda entram; se não, o passo falha), items (filmes, séries, indexadores, fornecedores de legendas ou torrents), missing (em falta, indexadores parados, legendas por encontrar ou torrents com erro), queue, issues, errors, details, transfer (só no qBittorrent: downloadSpeed, uploadSpeed, connection)) | "health.list" (count, errors, warnings, issues [{ level, source, message, url }], text — os avisos de saúde da própria app; no qBittorrent a ligação e os torrents com erro) | "queue.list" (count, failed, items [{ title, status, progress, timeLeft, error }], text — a fila do Radarr/Sonarr ou os torrents a descarregar) | "updates.list" (pending, installed, latest, text — a versão da app e as releases no GitHub) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Instalar é do fluxo das atualizações (na máquina da app, com snapshot): modelos radarr-install, sonarr-install, prowlarr-install, bazarr-install, qbittorrent-install.',
  '- jellyfin (Jellyfin, sem IA; accountId? = o Jellyfin, vazio se só houver um): { operation: "status.get" (version, server, playing (quantos estão a ver), pendingRestart) | "updates.list" (pending, installed, latest, text — o /System/Info do Jellyfin e as releases no GitHub) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Instalar é do fluxo das atualizações (na máquina do Jellyfin, com snapshot): modelo jellyfin-install.',
  '- giteamirror (Gitea Mirror, sem IA; accountId? = o Gitea Mirror, vazio se só houver um): { operation: "status.get" (version, status, database, repositories, failed (os repositórios a falhar; só com a chave)) | "updates.list" (pending, installed, latest, text — a mesma fonte do "Ver atualizações" da app: o /api/health do Gitea Mirror e as releases no GitHub) | "updates.open" (abre a versão nova em Espera por estudo; muda) }. Instalar é do fluxo das atualizações (na máquina do Gitea Mirror, com snapshot): modelo gitea-mirror-install.',
  '- zigbeedongle (SONOFF Dongle, coordenador Zigbee, sem IA e só de leitura; accountId? = o dongle, vazio se só houver um): { operation: "status.get" (name, online, loggedIn, error, haConnected, haDown (responde mas o Home Assistant/Zigbee2MQTT não está ligado), connectedFor (s), mode, esp32Version, esp32Latest, mg24Firmware, mg24Latest, esp32UpdateAvailable, mg24UpdateAvailable, updateAvailable, ieee, ip, mac, uptime (s), lastNotifications, lastNotification; desligado não falha: online false) | "updates.list" (count, pending, updates [{ title, installed, latest }], text — as versões novas do firmware que o dongle conhece; precisa da password) }. Não instala firmware nem muda nada no dongle. Modelo: zigbee-dongle-ping.',
  '- netbird (NetBird, VPN, sem IA e só de leitura; accountId? = o NetBird, vazio se só houver um; groups? = nomes de grupos separados por vírgula, vazio = todos os peers): { operation: "status.get" (name, peers, online, offline, offlinePeers, groups, policies, policiesEnabled, routes, networks, loginExpired, approvalRequired) | "peers.list" (filter: all|online|offline → count, peers [{ id, name, ip, connected, lastSeen, os, version, groups }], names, text) | "peers.check" (abre um aviso «em baixo» por peer desligado e fecha os dos que voltaram → total, downCount, down, text) }. Mudar o NetBird é só do Jarvis, com aprovação. Modelo: netbird-peer-down.',
  '- github (GitHub, sem IA; accountId? = a conta GitHub, vazio se só houver uma; repo: "dono/nome", aceita {{…}}; number, title, body e labels aceitam {{…}}): { operation: "issues.list" { state?: "open" | "closed" | "all", labels?: "a,b", limit?: 1–100 } (count, issues, text) | "issue.get" { number } (number, title, body, state, url, labels, author, createdAt, comments, text) | "issue.create" { title, body?, labels? } (number, url, title; muda) | "issue.comment" { number, body } (number, url, commentId; muda) | "issue.close" { number } (fecha; pede o sim dele) | "issue.reopen" { number } (number, state, url; muda) | "pulls.list" { state?, limit? } (count, pulls, text) | "runs.list" { status?: ex. "failure", branch?, limit?: 1–50 } (count, runs, failed, text — o GitHub Actions) }. Modelos: github-issue-to-task, github-issue-study.',
  '- ping (sem IA): { mode: "server" (serverId, accountIds? = só estas apps; vazio = todas as apps ligadas que correm nesse servidor) | "url" (url) | "urls" (urls, uma por linha; aceitam {{…}}) | "apps" (accountIds = as apps ligadas escolhidas, estejam onde estiverem — também as da casa sem servidor, como o SONOFF Dongle; vazio = todas as dos providers, ex. ["ZIGBEE_DONGLE"]; com o id da app, a caixa dela na Estrutura fica com a cor do ping); endereços https://… ou host:porta; attempts? (1-5, 2), retrySeconds? (10); notify? (true: uma notificação por serviço em baixo); todo? (true: uma tarefa nas Tarefas), todoList? ("Servidores", criada se não existir), todoParent? ("Serviços em baixo": a sub-lista da lista, criada se não existir; vazio = sem sub-lista); title? ("{serviço} em baixo · {servidor}"; marcadores {serviço} {servidor} {url} {erro} {vmid}); onlyNew? (true: o que já estava em baixo não se repete) } → total, downCount, newCount, backCount, down[], newDown[], back[], ok[], text; cada item { key, name, url, server, vmid, accountId, error, title }. "Já em baixo" = com uma notificação ou tarefa aberta desse serviço (deste workflow, de qualquer passo — usa dedupeKey {{cada.item.key}} —, ou o aviso de outro workflow para a app); cada item traz notificationOpen e taskOpen; com onlyNew só cria o que falta. Sem passos que criem avisos/tarefas, conta a execução anterior. Para mais passos: notify:false e todo:false, e depois Se {{ping.newCount}} gt 0 → Para cada {{ping.newDown}} → Notificar (kind "serviceDown", dedupeKey {{cada.item.key}}) e Tarefas (listMode "name", parent, dedupeKey). Não fecha nada sozinho.',
  '- doc (Escrever registo): { folder: "Servidores/{{cada.item.server}}/Logs e registos/Disco cheio" (as pastas criam-se), title, content, mode: "new" | "append" (junta uma entrada com a hora ao registo com o mesmo título) } — dá docId.',
  '- update (Atualização; as fases de uma atualização do projeto do servidor, o estudo, a pergunta e a instalação são os de sempre): { operation: "update.open" { accountIds?: [], providers?: ["HOME_ASSISTANT"], parts?: ["app" | "system" | "addons" | "hacs" | "firmware" | "other" | "apps"] } (vê já se há versão nova nas apps do filtro e abre as disponíveis em Espera por estudo; "app" é a própria app, no HA o Core; "system" o Supervisor e o OS; "addons" as apps do HA; dá opened, tasks) | "update.next" { target: "host" | "apps", serverIds?: [], accountIds?: [], providers?: [], parts?: [] } (saídas estudar · decidir · validar · nada; dá updateId, label, task, status) | "update.fromColumn" { stateId } (pega a primeira tarefa de atualização da coluna escolhida, pela ordem do quadro, uma de cada vez; dá updateId, taskId, label, task; saídas encontrou · nada) | "update.hasMore" { stateId } (vê se a "update.fromColumn" ainda pegaria alguma nessa coluna; dá count; saídas sim · nao) | "update.study" { updateId: "{{pegar.updateId}}", waitHours?: 24 } (pede o estudo ao agente e espera, mesmo que a atualização já tenha sido estudada; não mexe na coluna; a proposta do agente fica no registo; saídas feito · maisTarde (a versão tem menos de 7 dias: o agente pô-la em Rever mais tarde até ao lançamento + 7 dias, e volta sozinha ao estudo nessa data) · cancelada · falhou) | "update.ask" { updateId, question?, waitHours?: 72 } (Waiting for reply e espera pela decisão dele, venha da notificação, da tarefa ou do chat; saídas aprovou · recusou · maisTarde · semResposta · outro) | "update.checks" { updateId, window?: "02:00-06:00", minFreeGb?: 5, kernelApproval?, pveApproval?, majorApproval?, outsideWindow?: "wait" | "stop", onProblem?: "ask" | "fail" } (fora da janela espera, ou com outsideWindow "stop" sai por foraDaJanela; se uma falha volta para ele com o motivo, ou com onProblem "fail" fica Failed com o motivo, sem pergunta; saídas passou · falhou) | "update.install" { updateId, waitHours?: 12, onProblem?: "ask" | "fail" } (solta a instalação de sempre e espera; com onProblem "fail" um problema na instalação ou na verificação fica Failed com o aviso em vez de Waiting for reply; saídas feito · falhou · precisaDeTi) }. Uma atualização tratada por um workflow ligado só se instala depois do update.checks. Modelos: updates-study (Estudar as atualizações), ready-install-nightly (às 03:00 instala tudo o que está em Ready to update, sem perguntas; o que falha vai para Failed), proxmox-install, app-install, ha-install (o Home Assistant em si), ha-apps-install (as apps do HA), nextcloud-install (o Nextcloud em si), nextcloud-apps-install (as apps do Nextcloud), forgejo-install (o Forgejo), dispatcharr-install (o Dispatcharr), gametracker-install (o GamesTracker), immich-install (o Immich), clickhouse-install (o ClickHouse), nginx-install (o Nginx Proxy Manager), coolify-install (o Coolify), pbs-install (o PBS), frigate-install (o Frigate), jellyfin-install (o Jellyfin), radarr-install (o Radarr), sonarr-install (o Sonarr), prowlarr-install (o Prowlarr), bazarr-install (o Bazarr), qbittorrent-install (o qBittorrent), gitea-mirror-install (o Gitea Mirror).',
  '- merge (Juntar): { mode: "all" (espera por todos os ramos que ainda podem chegar) | "first" (segue com o primeiro) } — dá os campos de todos os ramos juntos e, em inputs, o de cada ramo pelo id.',
  '- subworkflow (Correr workflow): { workflowId, input?: objeto JSON ou ficha (ex.: "{{cada.item}}"), wait?: true (espera e dá o que o outro deu, em result e nos campos de cima) | false (segue logo, dá runId) } — o outro recebe os dados no "Quando" (data). Nunca o próprio nem um que já esteja na cadeia; no máximo 3 níveis.',
  '- stop (Parar): { status: "done" | "failed" | "restart", message, maxRestarts?: 50 } — acaba a execução; "restart" (Recomeçar o workflow) acaba bem e começa logo outra igual do início, no máximo maxRestarts vezes seguidas (não dá dentro de um forEach nem de um workflow chamado). Para repetir até esvaziar uma coluna: ... → update.hasMore → sim → stop restart.',
  '- notify (Notificar): { title, message, kind?: "notice" (Aviso) | "serviceDown" (Serviço em baixo), dedupeKey? (um aviso por chave), skipIfExists? (true: não cria se já houver um aberto com o mesmo título), action?: "open" (por omissão) | "close" (fecha o aviso que um notify deste workflow abriu com o mesmo dedupeKey — pô-lo no ramo em que o problema passou) }. O update.install tem notify? (true por omissão: o aviso "Instalado"/"Falhou" no fim). chat (Pôr no chat): { title, message, conversation: "new" | "same" }.',
  '- calendar (Calendário, sem IA): { operation: "event.create" (calendarName (criado se não existir; omissão Pessoal), title, date (AAAA-MM-DD, "AAAA-MM-DD HH:MM" ou ISO; aceita {{…}}), time? (HH:MM; sem hora = dia inteiro), durationMinutes? (60), location?, notes?, repeat? (DAILY|WEEKLY|MONTHLY|YEARLY), reminderMinutes?, tags? (por vírgulas; aceita {{…}}), color? (lavender|sage|grape|flamingo|banana|tangerine|peacock|graphite|blueberry|basil|tomato), dedupeKey? (um evento por chave: atualiza o mesmo)) → eventId, title, startAt, endAt | "events.list" (from? (omissão hoje), days? (1–60, 1), calendarName? = só esse) → count, items [{ title, start, end, allDay, location, calendar, when }], text | "event.delete" (dedupeKey: apaga o evento dessa chave) → deleted }.',
  '- todo (tarefa nas Tarefas): { listMode?: "choose" (listId de todo_lists) | "name" (listName, criada se não existir), parent? (sub-lista da lista, criada se não existir), title, notes, dedupeKey? (uma tarefa por chave: atualiza a mesma e reabre-a se estava feita), skipIfExists? (true: não cria se já houver uma por fazer com o mesmo título) }. board (quadro): criar { projectId, stateId? (ids de workflow_ids), assignee?: chave do agente ou "user", title, description, skipIfExists? (true: não cria se já houver uma aberta com o mesmo título no projeto) } ou mover { operation: "task.move", projectId, stateId, taskId: "{{pegar.taskId}}" } (move como MyHomeLab: a ligação da coluna às atualizações não corre) ou pôr um timer { operation: "task.timer", projectId, stateId (para onde vai), taskId, timerMode: "in" (amount, unit: minutes|hours|days) | "at" (at: data, aceita templates, "AAAA-MM-DD HH:MM" hora de Portugal) } (na data a tarefa passa sozinha para essa coluna e os workflows dela começam; dá taskId, at, to). As colunas também podem ter um timer próprio (Projetos → Definições: cada tarefa que entra vai para outra coluna depois de N dias ou na data de fim). O código não muda as tarefas das atualizações de coluna: são os workflows (task.move), ele e os agentes.',
  '- wait (Esperar): { amount, unit: "minutes" | "hours" | "days" }.',
  'Qualquer nó: config.retries (0–5), config.retryMinutes e config.timeoutMinutes (1–120). Se um nó falha e tem a saída "erro" ligada, segue por ela e lá {{<id>.error}} tem a mensagem. Sem saída "erro", config.onFail: "continue" ("Se falhar: continuar") deixa o erro no passo ({{<id>.error}}) e segue pela saída normal "out" — a execução acaba bem mas avisa; usa-o nos ramos independentes (ex.: uma app por ramo) para uma app que falha não parar as outras. Por omissão ("stop") a execução pára. Um passo com vários "pais" espera por todos os ramos que podem chegar.',
  'Fichas: "{{no.campo}}" põe o que um nó de trás deu (ex.: "{{resumir.text}}", "{{quando.subject}}", "{{ler.emails.0.subject}}"). Filtros com "|": {{ler.emails | count}}, {{ler.emails | join:", "}}, {{x.y | default:"nada"}}, {{x.y | json}}, {{quando.at | date:"dd/MM HH:mm"}} (Lisboa), {{ler.emails | first}}, {{x.y | upper}}, {{x.y | lower}}. Só fichas de passos que vêm antes (as outras ficam vazias).',
  'As ligações (edges): [{ from, port, to }] — port "out" (o normal), "sim"/"nao" (do Se), o port de uma categoria ou caso, "item"/"out" (Para cada), "out"/"vazio" (Filtrar) ou "erro" (se o nó falhar). Nada liga ao trigger e não há ciclos.',
].join('\n');

const FIELDS = {
  name: {
    type: 'string' as const,
    description: 'Curto (ex.: "Resumo do dia").',
  },
  description: {
    type: 'string' as const,
    description: 'Para que serve, numa ou duas frases.',
  },
  prompt: {
    type: 'string' as const,
    description:
      'O prompt geral: vale para todos os passos de agente (ex.: "português europeu, direto").',
  },
  agent: {
    type: 'string' as const,
    description: 'A chave do agente por defeito dos passos de agente.',
  },
  project: {
    type: 'string' as const,
    description: 'O id do projeto (vazio = solto, sem projeto).',
  },
  doc_ids: {
    type: 'array' as const,
    items: { type: 'string' as const },
    description: 'Os documentos gerais que todos os passos de agente leem.',
  },
  tag_ids: {
    type: 'array' as const,
    items: { type: 'string' as const },
    description:
      'As etiquetas do workflow (ids de workflow_ids; só as que já existem — quem as cria é ele, na página dos Workflows).',
  },
  nodes: {
    type: 'array' as const,
    items: { type: 'object' as const },
    description: NODES_HELP,
  },
  edges: { type: 'array' as const, items: { type: 'object' as const } },
  max_parallel: {
    type: 'integer' as const,
    description: 'Quantas execuções ao mesmo tempo (1–10; por omissão 1).',
  },
  settings: {
    type: 'object' as const,
    description:
      'As regras do workflow (juntam-se às que já há; um campo a null apaga-se): { maxSendsPerDay (emails por dia, por omissão 30; 0 = sem limite), quietFrom e quietTo ("HH:mm", horas de silêncio para os gatilhos "De X em X" e "Email novo"), retentionDays (dias que as execuções ficam guardadas, por omissão 30), serial (true = "Uma de cada vez, mesmo à espera": a seguinte só começa quando a anterior acabar, também se ela estiver num Esperar ou num estudo; para os workflows de fila como Estudar e Instalar), onError: { notify (avisar nas Notificações, por omissão true), workflowId (um workflow a correr quando este falha; recebe failedRun, workflow, error e node) } }.',
  },
};

interface ToolInput {
  workflow?: string;
  name?: string;
  description?: string;
  prompt?: string;
  agent?: string;
  project?: string;
  doc_ids?: string[];
  tag_ids?: string[];
  nodes?: unknown[];
  edges?: unknown[];
  max_parallel?: number;
  settings?: Record<string, unknown>;
  enabled?: boolean;
  status?: string;
  run?: string;
  data?: Record<string, unknown>;
  mode?: string;
  template?: string;
}

const toInput = (input: ToolInput): WorkflowInput => ({
  name: input.name,
  description: input.description,
  prompt: input.prompt,
  agentKey: input.agent,
  projectId: input.project === undefined ? undefined : input.project || null,
  docIds: input.doc_ids,
  tagIds: input.tag_ids,
  nodes: input.nodes,
  edges: input.edges,
  maxParallel: input.max_parallel,
  settings: input.settings,
});

const failure = (error: unknown) =>
  `Não deu: ${error instanceof Error ? error.message : String(error)}`;

/** O workflow em texto: os nós (com a config), as ligações, as regras e os avisos. */
const describe = (workflow: Workflow, warnings: string[] = []) => {
  const nodes = workflow.nodes as unknown as WorkflowNode[];
  const edges = workflow.edges as unknown as WorkflowEdge[];
  const settings = JSON.stringify(workflow.settings ?? {});
  return [
    `«${workflow.name}» (${workflow.id}) · ${workflow.enabled ? 'ligado' : 'desligado'}${workflow.nextRunAt ? ` · próxima ${lisbonLabel(workflow.nextRunAt)}` : ''}`,
    workflow.description ? `Para quê: ${workflow.description}` : null,
    workflow.prompt ? `Prompt geral: ${workflow.prompt}` : null,
    workflow.agentKey ? `Agente por defeito: ${workflow.agentKey}` : null,
    workflow.docIds.length
      ? `Documentos gerais: ${workflow.docIds.join(', ')}`
      : null,
    settings !== '{}' ? `Regras: ${settings}` : null,
    'Nós:',
    ...nodes.map(
      (node) =>
        `- ${node.id} · ${NODE_LABELS[node.type] ?? node.type} «${node.name}» ${JSON.stringify(node.config)}${node.note ? ` — nota: ${node.note}` : ''}`,
    ),
    'Ligações:',
    ...(edges.length
      ? edges.map((edge) => `- ${edge.from} --${edge.port}--> ${edge.to}`)
      : ['(nenhuma)']),
    ...(warnings.length
      ? [
          'Avisos (corrige se não for de propósito):',
          ...warnings.map((w) => `- ${w}`),
        ]
      : []),
  ]
    .filter((line) => line !== null)
    .join('\n');
};

/**
 * Os workflows pelo Jarvis: ver, criar (também de um modelo) e mudar o desenho, simular,
 * correr, cancelar e repetir execuções. O que um agente cria fica desligado (rascunho) até
 * ele dizer no chat para ligar; mudar, correr, cancelar e repetir só com ele no chat.
 */
export function buildWorkflowTools(context: AgentContext): AgentTool[] {
  const agentKey = context.agentKey ?? 'ceo';
  const withUser = () => userWroteThisTurn(context.source);
  const find = (value: string | undefined) =>
    context.workflows.findForAgent(context.userId, value ?? '');

  return [
    {
      name: 'workflow_list',
      description:
        'Os workflows (página Workflows): o nome, o projeto, se está ligado, a próxima vez e a última execução.',
      inputSchema: { type: 'object', properties: {} },
      handler: async () => {
        const workflows = await context.workflows.list(context.userId);
        if (!workflows.length) return 'Ainda não há workflows.';
        return workflows
          .map(
            (workflow) =>
              `- «${workflow.name}» (${workflow.id}) · ${workflow.project?.name ?? 'sem projeto'} · ${workflow.enabled ? 'ligado' : 'desligado'}${workflow.nextRunAt ? ` · próxima ${lisbonLabel(workflow.nextRunAt)}` : ''}${workflow.lastRun ? ` · última ${lisbonLabel(workflow.lastRun.startedAt)} ${workflow.lastRun.status}` : ''}`,
          )
          .join('\n');
      },
    },
    {
      name: 'workflow_get',
      description:
        'Um workflow por inteiro: o prompt, os documentos, as regras, os nós com a config, as ligações e os avisos do desenho.',
      inputSchema: {
        type: 'object',
        properties: { workflow: WORKFLOW },
        required: ['workflow'],
      },
      handler: async (input: ToolInput) => {
        const found = await find(input.workflow);
        return typeof found === 'string'
          ? found
          : describe(found, context.workflows.warnings(found));
      },
    },
    {
      name: 'workflow_ids',
      description:
        'Os ids para a config dos nós: as contas Gmail ligadas (accountIds) e os projetos do quadro com as colunas (projectId, stateId); e as etiquetas dos workflows (tag_ids). As listas das Tarefas (listId) vêm de todo_lists; os outros workflows (workflowId) de workflow_list.',
      inputSchema: { type: 'object', properties: {} },
      handler: async () => {
        const [accounts, projects, tags] = await Promise.all([
          context.workflows.gmailAccounts(context.userId),
          context.workflows.boardTargets(context.userId),
          context.workflows.tagTargets(context.userId),
        ]);
        return [
          'Contas Gmail:',
          ...(accounts.length
            ? accounts.map(
                (account) =>
                  `- ${account.emailAddress ?? '(sem email)'} · ${account.id}`,
              )
            : ['(nenhuma ligada)']),
          'Projetos (colunas):',
          ...(projects.length
            ? projects.map(
                (project) =>
                  `- «${project.name}» · ${project.id} · ${project.states.map((state) => `${state.name} ${state.id}`).join(' | ') || 'sem colunas'}`,
              )
            : ['(nenhum)']),
          'Etiquetas:',
          ...(tags.length
            ? tags.map((tag) => `- «${tag.name}» · ${tag.id}`)
            : ['(nenhuma)']),
        ].join('\n');
      },
    },
    {
      name: 'workflow_create',
      description:
        'Cria um workflow (um desenho de passos: um "Quando", ações fixas sem IA, passos de agente, condições, esperas). Fica DESLIGADO, como rascunho: diz-lhe o que criaste e pergunta se o liga. Usa ações fixas sempre que o passo não precisa de pensar (ler emails, correr regras, notificar); o agente só onde é preciso decidir ou escrever. Depois de criar, workflow_test simula-o.',
      inputSchema: {
        type: 'object',
        properties: FIELDS,
        required: ['name', 'nodes', 'edges'],
      },
      handler: async (input: ToolInput) => {
        try {
          const workflow = await context.workflows.create(
            context.userId,
            { ...toInput(input), enabled: false },
            agentKey,
          );
          return `Criado (desligado): ${describe(workflow, context.workflows.warnings(workflow))}\nEle vê-o e edita-o em Workflows.`;
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: 'workflow_templates',
      description:
        'Os modelos para começar um workflow (resumo diário, faturas, rascunhos de resposta, email → tarefa, limpeza semanal): a chave, o nome e o que fazem.',
      inputSchema: { type: 'object', properties: {} },
      handler: () =>
        Promise.resolve(
          context.workflows
            .templates()
            .map(
              (template) =>
                `- ${template.key} · «${template.name}»: ${template.description}`,
            )
            .join('\n'),
        ),
    },
    {
      name: 'workflow_create_from_template',
      description:
        'Cria um workflow a partir de um modelo (workflow_templates). Fica DESLIGADO: depois ajusta-o com workflow_update (ex.: a pesquisa, o projeto) e pergunta-lhe se o liga.',
      inputSchema: {
        type: 'object',
        properties: {
          template: {
            type: 'string' as const,
            description: 'A chave do modelo (de workflow_templates).',
          },
          name: FIELDS.name,
          project: FIELDS.project,
        },
        required: ['template'],
      },
      handler: async (input: ToolInput) => {
        try {
          const workflow = await context.workflows.createFromTemplate(
            context.userId,
            input.template ?? '',
            { name: input.name, projectId: input.project || null },
            agentKey,
          );
          return `Criado (desligado): ${describe(workflow, context.workflows.warnings(workflow))}`;
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: 'workflow_update',
      description:
        'Muda um workflow: o que mandares substitui (nodes e edges vão sempre inteiros, lê-os antes com workflow_get; settings junta-se às que há). enabled liga ou desliga — só quando ele o pedir agora no chat. Cada mudança fica nas versões (ele pode voltar atrás no editor).',
      inputSchema: {
        type: 'object',
        properties: {
          workflow: WORKFLOW,
          ...FIELDS,
          enabled: { type: 'boolean' as const },
        },
        required: ['workflow'],
      },
      handler: async (input: ToolInput) => {
        const found = await find(input.workflow);
        if (typeof found === 'string') return found;
        if (!withUser()) {
          return 'Recusado: os workflows só mudam com ele no chat. Propõe-lhe a mudança no aviso.';
        }
        try {
          const workflow = await context.workflows.update(
            context.userId,
            found.id,
            {
              ...toInput(input),
              ...(input.enabled !== undefined
                ? { enabled: input.enabled }
                : {}),
            },
            agentKey,
          );
          return `Mudado: ${describe(workflow, context.workflows.warnings(workflow))}`;
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: 'workflow_test',
      description:
        'Simula um workflow inteiro sem guardar execução: os passos que mudam coisas (envios, etiquetas, tarefas, avisos, agentes, "Correr workflow") não correm — dizem o que fariam; os de IA rápida correm a sério (gastam tokens) e os que leem também. O "Para cada" faz só a primeira volta. Usa-o depois de criar ou mudar um workflow.',
      inputSchema: {
        type: 'object',
        properties: { workflow: WORKFLOW, data: DATA },
        required: ['workflow'],
      },
      handler: async (input: ToolInput) => {
        const found = await find(input.workflow);
        if (typeof found === 'string') return found;
        // Os passos de IA correm a sério na simulação: só quando ele pede no chat.
        const spends = (found.nodes as unknown as { type: string }[]).some(
          (node) => node.type === 'ai',
        );
        if (spends && !withUser())
          return 'Recusado: este workflow tem passos de IA, que na simulação correm a sério e gastam tokens. Só simulo quando ele pede no chat.';
        try {
          const result = await context.workflows.simulate(
            context.userId,
            found.id,
            { data: input.data },
          );
          return [
            `Simulação de «${found.name}»: ${result.status === 'done' ? 'acabou bem' : `falhou${result.error ? ` (${result.error})` : ''}`}`,
            ...result.steps.map(
              (step) =>
                `- ${step.nodeName} (${step.nodeId}) · ${step.status}${step.dryRun ? ' · simulado' : ''}${step.port && step.port !== 'out' ? ` → ${step.port}` : ''} · ${step.summary.slice(0, 200)}`,
            ),
          ].join('\n');
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: 'workflow_run',
      description:
        'Corre um workflow agora (mesmo desligado), quando ele pede, opcionalmente com dados de entrada. Ele acompanha em Workflows → Execuções.',
      inputSchema: {
        type: 'object',
        properties: { workflow: WORKFLOW, data: DATA },
        required: ['workflow'],
      },
      handler: async (input: ToolInput) => {
        const found = await find(input.workflow);
        if (typeof found === 'string') return found;
        if (!withUser())
          return 'Recusado: só corre à mão quando ele pede no chat.';
        try {
          const run = await context.workflows.startRun(
            context.userId,
            found.id,
            'jarvis',
            input.data && Object.keys(input.data).length
              ? { data: input.data }
              : {},
          );
          return `A correr: execução ${run.id} de «${found.name}». Começa em segundos; o resultado fica em Workflows → Execuções.`;
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: 'workflow_cancel',
      description:
        'Cancela uma execução que ainda está na fila, a correr ou à espera (e as voltas e os workflows que ela chamou). Só quando ele pede.',
      inputSchema: {
        type: 'object',
        properties: { run: RUN },
        required: ['run'],
      },
      handler: async (input: ToolInput) => {
        if (!withUser()) return 'Recusado: só cancela quando ele pede no chat.';
        try {
          const run = await context.workflows.cancelRun(
            context.userId,
            input.run ?? '',
          );
          return `Cancelada: execução ${run.id} de «${run.workflow.name}».`;
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: 'workflow_retry',
      description:
        'Volta a correr uma execução: mode "retry" (por omissão) continua do passo que falhou, com o que os outros já tinham dado; "rerun" começa do início com os mesmos dados do gatilho. Só quando ele pede.',
      inputSchema: {
        type: 'object',
        properties: {
          run: RUN,
          mode: {
            type: 'string' as const,
            enum: ['retry', 'rerun'],
          },
        },
        required: ['run'],
      },
      handler: async (input: ToolInput) => {
        if (!withUser())
          return 'Recusado: só volta a correr quando ele pede no chat.';
        try {
          const run = await context.workflows.restartRun(
            context.userId,
            input.run ?? '',
            input.mode === 'rerun' ? 'rerun' : 'retry',
          );
          return `A correr de novo: execução ${run.id}. O resultado fica em Workflows → Execuções.`;
        } catch (error) {
          return failure(error);
        }
      },
    },
    {
      name: 'workflow_runs',
      description:
        'As execuções (de um workflow, ou de todos): o estado, onde está ou como acabou, e o erro. Com run, o pormenor de uma: cada passo, o que deu e o erro.',
      inputSchema: {
        type: 'object',
        properties: {
          workflow: WORKFLOW,
          run: {
            type: 'string' as const,
            description: 'O id de uma execução, para o pormenor.',
          },
          status: {
            type: 'string' as const,
            description:
              'Filtrar: QUEUED, RUNNING, WAITING, DONE, FAILED, CANCELLED (vários separados por vírgula).',
          },
        },
      },
      handler: async (input: ToolInput) => {
        if (input.run) {
          try {
            const run = await context.workflows.runWithLogs(
              context.userId,
              input.run,
            );
            return [
              `Execução ${run.id} de «${run.workflow.name}» · ${run.status} · começou ${lisbonLabel(run.startedAt)}${run.error ? ` · erro: ${run.error}` : ''}`,
              ...run.steps.map(
                (step) =>
                  `- ${step.nodeName} (${step.nodeId}) · ${step.status}${step.port && step.port !== 'out' ? ` → ${step.port}` : ''} · ${step.summary ?? ''}${step.error ? ` · erro: ${step.error}` : ''}`,
              ),
              ...(run.children.length
                ? [
                    `Execuções filhas (${run.children.length}):`,
                    ...run.children
                      .slice(0, 30)
                      .map(
                        (child) =>
                          `- ${child.id} · ${child.trigger === 'forEach' ? `volta ${(child.index ?? 0) + 1}${child.itemPreview ? ` «${child.itemPreview}»` : ''}` : `«${child.workflow.name}»`} · ${child.status}${child.error ? ` · erro: ${child.error}` : ''}`,
                      ),
                  ]
                : []),
            ].join('\n');
          } catch (error) {
            return failure(error);
          }
        }
        let workflowId: string | undefined;
        if (input.workflow) {
          const found = await find(input.workflow);
          if (typeof found === 'string') return found;
          workflowId = found.id;
        }
        const runs = await context.workflows.runs(context.userId, {
          workflowId,
          status: input.status,
        });
        if (!runs.length) return 'Sem execuções.';
        return runs
          .slice(0, 30)
          .map(
            (run) =>
              `- ${run.id} · «${run.workflow.name}» · ${run.status} · ${lisbonLabel(run.startedAt)} · ${run.steps[0] ? `${run.steps[0].nodeName}: ${run.steps[0].summary ?? run.steps[0].status}` : ''}${run.error ? ` · erro: ${run.error}` : ''}`,
          )
          .join('\n');
      },
    },
  ];
}
