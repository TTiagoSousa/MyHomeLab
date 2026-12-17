import { cleanQuestionOptions } from './helpers/questionOptions';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  AppUpdate,
  AppUpdateStatus,
  ConnectedAccount,
  DocKind,
  NotificationKind,
  Prisma,
  ProjectKind,
  ServerConnection,
  UpdateAttemptKind,
  UpdateCheckPhase,
} from 'src/generated/prisma/client/client';
import { DocsService, lisbonTime } from 'src/docs/docs.service';
import { ServerCommandService } from 'src/server-connection/server-command.service';
import {
  ServerConnectionService,
  toProxmoxConnection,
} from 'src/server-connection/server-connection.service';
import { createProxmoxClient } from 'src/proxmox/proxmox.client';
import {
  ServerUpdates,
  serverUpdates,
  systemPackages,
} from 'src/server-connection/helpers/serverUpdates';
import {
  HOST_UPDATE_KINDS,
  HostUpdateKind,
  hostUpdateKind,
} from './helpers/hostUpdateKind';
import { NotificationService } from 'src/notification/notification.service';
import { CheckState, UpdateAttemptService } from './update-attempt.service';
import { cleanVersion, compareVersions } from 'src/integrations/releases';
import { HaUpdateItem } from 'src/home-assistant/helpers/haUpdates';
import { normalizeText } from 'src/docs/helpers/docText';
import { BoardStatus } from './task-board/taskBoard';
import { BoardService, StateListener } from 'src/board/board.service';
import { readinessChecks } from './helpers/readinessChecks';
import {
  afterPoints,
  beforePoints,
  studyPoints,
  describeChecks,
  isMajorJump,
} from './helpers/updateChecks';
import { UpdateRecordService } from './update-record.service';
import { HaComponentsService } from './ha-components.service';
import { NextcloudAppsService } from './nextcloud-apps.service';
import { UpdateRunnerService } from './update-runner.service';
import {
  ACCOUNT_VIEW,
  ATTEMPT_LEGEND,
  FINISHED_OR_RUNNING,
  FROM_BOARD,
  HEADLINE_ICON,
  INSTALL_AGAIN_MS,
  PENDING_EVIDENCE,
  OPEN,
  PREPARED,
  PURGEABLE,
  RECHECK_MAX_DAYS,
  RISK,
  STATUS_NAMES,
  STUDY_SAVE_FROM,
  STUDY_RETRIES,
  HOST_VIEW,
  PVE_ROADMAP_URL,
  UPDATE_INCLUDE,
} from './app-update.constants';
import {
  PrepareInput,
  SaveUpdateSetting,
  StudyInput,
  UpdateWithAccount,
} from './app-update.types';
import { addDays, lisbon, now } from './helpers/updateDates';
import { installRequest } from './helpers/installRequest';
import {
  cleanList,
  historyOf,
  howToUpdate,
  isAvailable,
  isHaComponent,
  isHostUpdate,
  plain,
  sourcesOf,
  updateLabel,
} from './helpers/updateFields';
import { newerVersion } from './helpers/newerVersion';
import { verifyQuestion } from './helpers/verifyQuestion';
import { boardMoveAllowed } from './helpers/boardMoveAllowed';
import { agentChecks, checklistGaps, specDocsOf } from './helpers/checklist';
import { attemptChecks } from './helpers/attemptChecks';
import { codeChecks, commonChecks, hostChecks } from './helpers/measuredChecks';
import { findGuest } from './helpers/findGuest';
import { updateDocs } from './helpers/updateDocs';
import { specText } from './helpers/specText';
import { studyRequest } from './helpers/studyRequest';
import { nextcloudAppsBrief } from './helpers/nextcloudAppsBrief';
import { describeStatus } from './helpers/describeStatus';
import { INSTALL_RUNS, pausedInstall } from './helpers/installRetry';

/** O update_status espera por comandos a correr até este tempo, de tantos em tantos. */
const STATUS_WAIT_MS = 60_000;
const STATUS_POLL_MS = 5_000;
import { releaseNotes } from './helpers/releaseNotes';
import { knownIssues } from './helpers/knownIssues';
import { readSetting } from './helpers/readSetting';
import { updateTarget } from './helpers/updateTarget';
import {
  UpdateCronOptions,
  UpdatePart,
  partOfUpdate,
} from './helpers/updateCronOptions';

/** O histórico de uma verificação reposta no arranque (só se repõe uma vez por instalação). */
const VERIFY_RESUMED =
  '🔁 O MyHomeLab reiniciou a meio da verificação: volta a verificar.';

/** Uma atualização do host a correr ou por verificar: a verificação dos servidores não lhe mexe. */
const HOST_BUSY: AppUpdateStatus[] = [
  AppUpdateStatus.IN_PROGRESS,
  AppUpdateStatus.VERIFYING,
];

export type {
  PrepareInput,
  SaveUpdateSetting,
  StudyInput,
} from './app-update.types';
import { BOOT_TIME } from 'src/utils/bootTime';
import { deferUntilActive } from 'src/instance/instanceMode';

/**
 * As atualizações das apps ligadas, de ponta a ponta: uma versão nova vira uma
 * tarefa em Projetos, no projeto do servidor (Todo), espera pelo estudo, o agente estuda-a
 * (Study) e fica Ready to update, Waiting for reply ou Voltar a estudar mais
 * tarde. Quando o utilizador diz, o agente valida as regras com prova e o
 * MyHomeLab faz o snapshot, corre os comandos, confirma a versão nova e, se
 * falhar, volta ao snapshot. O código mede e regista; as regras estão nos
 * documentos.
 */
@Injectable()
export class AppUpdateService implements OnModuleInit, OnApplicationBootstrap {
  private readonly logger = new Logger(AppUpdateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly docs: DocsService,
    private readonly serverCommands: ServerCommandService,
    private readonly servers: ServerConnectionService,
    private readonly notifications: NotificationService,
    private readonly attempts: UpdateAttemptService,
    private readonly board: BoardService,
    private readonly record: UpdateRecordService,
    private readonly haComponents: HaComponentsService,
    private readonly nextcloudApps: NextcloudAppsService,
    private readonly runner: UpdateRunnerService,
  ) {}

  onModuleInit() {
    this.serverCommands.registerUpdateRunner((row) =>
      this.runner.runApproved(row),
    );
    this.board.onStateChange((change) => this.onBoardMove(change));
    this.servers.onUpdatesChecked((server, result) =>
      this.onServerUpdatesChecked(server, result),
    );
    this.docs.onChange((userId, doc) => this.onRulesChanged(userId, doc));
    this.board.onPurgeUpdates((userId, ids) =>
      this.purgeFinished(userId, true, ids),
    );
    this.board.onComment(async (taskId) => {
      const update = await this.prisma.appUpdate.findFirst({
        where: { boardTaskId: taskId },
        select: { id: true },
      });
      if (update) await this.record.refreshLog(update.id);
    });
  }

  /**
   * Uma regra obrigatória mudou: as especificações feitas com as regras antigas
   * (preparadas e ainda por correr) ficam com o aviso no histórico, para o
   * agente preparar outra vez antes de correr.
   */
  private async onRulesChanged(
    userId: string,
    doc: { id: string; title: string; kind: DocKind },
  ) {
    if (doc.kind !== DocKind.RULES) return;
    const prepared = await this.prisma.appUpdate.findMany({
      where: { userId, status: { in: PREPARED }, spec: { not: null } },
    });
    for (const update of prepared) {
      await this.record.save(
        update,
        {},
        `📜 As regras mudaram ("${doc.title}") depois de a especificação ser escrita: prepara outra vez antes de correr.`,
      );
    }
  }

  /**
   * Ao arrancar: os estudos e verificações que ficaram a meio voltam à fila, e as
   * atualizações em aberto sem tarefa no quadro ganham uma. Em segundo plano.
   */
  onApplicationBootstrap() {
    if (deferUntilActive(() => this.onApplicationBootstrap())) return;
    void (async () => {
      const interrupted = await this.prisma.appUpdate.findMany({
        where: { status: AppUpdateStatus.STUDYING, studiedAt: null },
      });
      // Conta como tentativa falhada (volta daqui a 3 horas, e só uma vez): se o
      // próprio estudo é o que esgota a memória, repô-lo logo fazia um ciclo de
      // reinícios sem fim.
      for (const update of interrupted) {
        await this.markStudy(
          update.id,
          false,
          'O MyHomeLab reiniciou a meio do estudo (pode ter faltado memória)',
        );
      }
      // Uma instalação a meio quando o MyHomeLab reiniciou já não volta: fica em
      // Failed (com o aviso), senão bloqueava todas as instalações seguintes.
      // Só o que começou no processo anterior: os agendadores já podem ter começado
      // trabalho novo neste (que não é para dar como interrompido).
      const installing = await this.prisma.appUpdate.findMany({
        where: {
          status: AppUpdateStatus.IN_PROGRESS,
          OR: [{ startedAt: null }, { startedAt: { lt: BOOT_TIME } }],
        },
      });
      for (const update of installing) {
        await this.record.save(
          update,
          { status: AppUpdateStatus.FAILED, finishedAt: new Date() },
          `O MyHomeLab reiniciou a meio da instalação: confirma o estado da app${update.snapshotName ? ` (o snapshot antes de instalar é ${update.snapshotName})` : ''} e volta a pô-la em Ready to update quando quiseres tentar outra vez.`,
        );
      }
      // A instalação pedida ao agente quando o MyHomeLab reiniciou: ninguém a fazia e,
      // 20 horas depois, instalava-se sozinha a uma hora que ele não esperava. Fica à
      // espera dele, como uma instalação que não avançou (repô-la logo podia fazer um
      // ciclo de reinícios, se foi ela que esgotou a memória).
      const requested = await this.prisma.appUpdate.findMany({
        where: {
          status: AppUpdateStatus.READY,
          installStartedAt: { lt: BOOT_TIME },
        },
      });
      for (const update of requested) {
        await this.record.save(
          update,
          {
            status: AppUpdateStatus.WAITING,
            installStartedAt: null,
            question:
              'O MyHomeLab reiniciou quando ia instalar esta atualização. Escolhe: Ready to update (tenta outra vez já), Recheck later ou Cancelled.',
          },
          '⚠ O MyHomeLab reiniciou quando ia instalar: não instalou nada. Fica à espera de ti.',
        );
      }
      // Uma verificação reposta a cada arranque fazia um ciclo se fosse ela a derrubar o
      // MyHomeLab: só se repõe uma vez (a segunda passa a esperar por ele).
      const verifying = await this.prisma.appUpdate.findMany({
        where: {
          status: AppUpdateStatus.VERIFYING,
          afterChecks: { equals: Prisma.DbNull },
          verifyStartedAt: { lt: BOOT_TIME },
        },
      });
      for (const update of verifying) {
        const resumed = historyOf(update).some(
          (entry) =>
            entry.text === VERIFY_RESUMED &&
            (!update.startedAt || new Date(entry.at) >= update.startedAt),
        );
        if (resumed) {
          await this.verifyStalled(
            update.id,
            'o MyHomeLab reiniciou duas vezes a meio da verificação',
          );
          continue;
        }
        await this.record.save(
          update,
          { verifyStartedAt: null },
          VERIFY_RESUMED,
        );
      }
      // As validações que estavam a meio morreram com o reinício.
      await this.attempts.stopInterrupted();
      const withoutTask = await this.prisma.appUpdate.findMany({
        where: { boardTaskId: null, status: { in: OPEN } },
      });
      for (const update of withoutTask) await this.record.save(update, {});
      // Os registos de antes das pastas vão para Servidores/<servidor>/Logs e registos.
      const loose = await this.prisma.appUpdate.findMany({
        where: { logDocId: { not: null } },
        select: { id: true, logDocId: true },
      });
      const unfiled = await this.prisma.doc.findMany({
        where: {
          id: { in: loose.map((update) => update.logDocId!) },
          sectionId: null,
        },
        select: { id: true },
      });
      const unfiledIds = new Set(unfiled.map((doc) => doc.id));
      for (const update of loose) {
        if (unfiledIds.has(update.logDocId!))
          await this.record.refreshLog(update.id);
      }
    })().catch((error: unknown) =>
      this.logger.warn(
        `Atualizações ao arrancar: ${error instanceof Error ? error.message : String(error)}`,
      ),
    );
  }

  // ── Definições ──────────────────────────────────────────────────────────

  getSetting(userId: string) {
    return readSetting(this.prisma, userId);
  }

  async saveSetting(userId: string, input: SaveUpdateSetting) {
    const data = {
      ...(input.boardModules
        ? {
            boardModules: [
              ...new Set(
                input.boardModules.map((name) => name.trim()).filter(Boolean),
              ),
            ].slice(0, 10),
          }
        : {}),
    };
    await this.prisma.updateWorkflowSetting.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    return this.getSetting(userId);
  }

  // ── Ler ─────────────────────────────────────────────────────────────────

  list(userId: string) {
    return this.prisma.appUpdate.findMany({
      where: { userId },
      include: { account: ACCOUNT_VIEW, hostServer: HOST_VIEW },
      orderBy: [{ updatedAt: 'desc' }],
      take: 100,
    });
  }

  async get(userId: string, id: string): Promise<UpdateWithAccount> {
    const update = await this.prisma.appUpdate.findFirst({
      where: { id, userId },
      include: UPDATE_INCLUDE,
    });
    if (!update) throw new NotFoundException('Atualização não encontrada');
    return plain(update);
  }

  /**
   * Uma atualização pelo que o agente escreve: o id, a tarefa do quadro
   * ("HOMELAB-12") ou o nome da app (a em aberto mais recente).
   */
  async findForAgent(
    userId: string,
    ref: string,
  ): Promise<UpdateWithAccount | string> {
    const needle = ref.trim();
    const direct = await this.prisma.appUpdate.findFirst({
      where: {
        userId,
        OR: [
          { id: needle },
          { boardTaskKey: { equals: needle, mode: 'insensitive' } },
        ],
      },
      include: UPDATE_INCLUDE,
    });
    if (direct) return plain(direct);
    const open = await this.prisma.appUpdate.findMany({
      where: { userId, status: { in: OPEN } },
      include: UPDATE_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    const wanted = normalizeText(needle);
    const matches = open.filter((update) =>
      normalizeText(updateLabel(update)).includes(wanted),
    );
    if (matches.length === 1) return plain(matches[0]);
    if (!matches.length) {
      return `Não há nenhuma atualização em aberto de "${ref}". Vê as que há com updates_list.`;
    }
    return `"${ref}" pode ser: ${matches.map((update) => `${updateLabel(update)} ${update.toVersion} (${update.id})`).join(', ')}. Usa o id.`;
  }

  // ── Versões novas ───────────────────────────────────────────────────────

  /**
   * Chamado depois de se ver a versão de uma app: uma versão nova abre uma
   * atualização (e a tarefa no quadro); uma ainda mais nova antes de tratada
   * atualiza a mesma e volta ao estudo; se a app já estiver em dia (alguém a
   * atualizou à mão), a atualização em aberto fica feita.
   */
  async onVersionChecked(account: ConnectedAccount): Promise<void> {
    const open = await this.prisma.appUpdate.findFirst({
      where: { accountId: account.id, component: null, status: { in: OPEN } },
      orderBy: { createdAt: 'desc' },
    });
    if (!account.appLatestVersion) {
      if (
        open &&
        open.status !== AppUpdateStatus.IN_PROGRESS &&
        account.appVersion &&
        // Só fica feita se a versão vista chegou mesmo à da atualização: sem versão
        // nova na fonte (fonte em baixo, release retirada) não prova nada.
        compareVersions(account.appVersion, open.toVersion) >= 0
      ) {
        const result = `A app já está na versão ${account.appVersion} (atualizada fora do MyHomeLab).`;
        await this.record.save(
          open,
          { status: AppUpdateStatus.DONE, result, finishedAt: now() },
          result,
        );
      }
      return;
    }
    const latest = cleanVersion(account.appLatestVersion);
    if (open) {
      if (
        cleanVersion(open.toVersion) === latest ||
        open.status === AppUpdateStatus.IN_PROGRESS
      ) {
        return;
      }
      const newer = newerVersion(open, latest);
      await this.record.save(
        open,
        { toVersion: latest, releaseUrl: account.appLatestUrl, ...newer.data },
        newer.text,
      );
      return;
    }
    // Uma versão já tratada (cancelada por ele, falhada, feita) não abre outra
    // tarefa; só uma versão mais nova volta a abrir.
    const handled = await this.prisma.appUpdate.findMany({
      where: { accountId: account.id, component: null },
      select: { toVersion: true },
    });
    if (handled.some((update) => cleanVersion(update.toVersion) === latest)) {
      return;
    }
    const created = await this.prisma.appUpdate.create({
      data: {
        userId: account.userId,
        accountId: account.id,
        fromVersion: account.appVersion ?? '?',
        toVersion: latest,
        releaseUrl: account.appLatestUrl,
      },
    });
    await this.record.save(
      created,
      {},
      `Saiu a versão ${latest} (está instalada a ${created.fromVersion}). Fica disponível (um agente abre-a quando a tratar).`,
    );
  }

  /**
   * Chamado depois de se ver as atualizações de um servidor (de 6 em 6 horas). No host há
   * duas atualizações à parte, cada uma com a sua tarefa e o seu estudo:
   * - a versão nova do Proxmox VE (o pve-manager; instala-se com tudo o que vem com ela);
   * - os pacotes do sistema por atualizar (`hostPackages`: o kernel e o resto do Debian,
   *   sem o próprio Proxmox VE).
   * Se uma já estiver em dia (atualizada à mão ou pela outra), a em aberto fica feita.
   */
  async onServerUpdatesChecked(
    server: ServerConnection,
    result: ServerUpdates,
  ): Promise<void> {
    // Sem a lista de todos os nós não se sabe o que há por atualizar.
    if (!result.nodes.length || result.nodes.some((node) => node.error)) return;
    const open = await this.prisma.appUpdate.findMany({
      where: { hostServerId: server.id, status: { in: OPEN } },
      orderBy: { createdAt: 'desc' },
    });
    await this.checkHostVersion(
      server,
      result,
      open.find((update) => update.hostPackages === null) ?? null,
    );
    await this.checkHostPackages(
      server,
      result,
      open.find((update) => update.hostPackages !== null) ?? null,
    );
  }

  /** A versão do Proxmox VE: abre a nova, ou fecha a em aberto se já está em dia. */
  private async checkHostVersion(
    server: ServerConnection,
    result: ServerUpdates,
    open: AppUpdate | null,
  ) {
    // A correr ou por verificar, não se mexe (perdia-se o estudo e a instalação).
    if (open && HOST_BUSY.includes(open.status)) return;
    if (result.pve) {
      await this.openHostVersion(server, result, open);
      return;
    }
    if (!open) return;
    const done = 'O Proxmox VE já está em dia (atualizado fora do MyHomeLab).';
    await this.record.save(
      open,
      { status: AppUpdateStatus.DONE, result: done, finishedAt: now() },
      done,
    );
  }

  /** Os pacotes do sistema (sem o Proxmox VE): abre, acerta o número ou fecha. */
  private async checkHostPackages(
    server: ServerConnection,
    result: ServerUpdates,
    open: AppUpdate | null,
  ) {
    if (open && HOST_BUSY.includes(open.status)) return;
    const total = systemPackages(result).length;
    if (open && !total) {
      const done =
        'Os pacotes do sistema já estão instalados (fora do MyHomeLab ou com a versão nova do Proxmox VE).';
      await this.record.save(
        open,
        { status: AppUpdateStatus.DONE, result: done, finishedAt: now() },
        done,
      );
      return;
    }
    if (!total) return;
    if (open) {
      if (open.hostPackages !== total) {
        await this.record.save(
          open,
          { hostPackages: total },
          `Há agora ${total} pacotes do sistema por atualizar (eram ${open.hostPackages}).`,
        );
      }
      return;
    }
    // Cancelada ou falhada por ele: só volta a abrir se aparecerem mais pacotes.
    const last = await this.prisma.appUpdate.findFirst({
      where: { hostServerId: server.id, hostPackages: { not: null } },
      orderBy: { createdAt: 'desc' },
    });
    if (
      last &&
      (
        [AppUpdateStatus.CANCELLED, AppUpdateStatus.FAILED] as AppUpdateStatus[]
      ).includes(last.status) &&
      (last.hostPackages ?? 0) >= total
    ) {
      return;
    }
    const installed = await createProxmoxClient(toProxmoxConnection(server))
      .version()
      .then(({ version }) => cleanVersion(version))
      .catch(() => null);
    if (!installed) return;
    const created = await this.prisma.appUpdate.create({
      data: {
        userId: server.userId,
        hostServerId: server.id,
        serverConnectionId: server.id,
        fromVersion: installed,
        toVersion: installed,
        hostPackages: total,
      },
    });
    await this.record.save(
      created,
      {},
      `Há ${total} pacotes do sistema por atualizar no ${server.name} (o Proxmox VE está na ${installed}${result.pve ? `; a versão nova ${cleanVersion(result.pve.to)} é outra atualização` : ''}). Fica disponível (um agente abre-a quando a tratar).`,
    );
  }

  /**
   * O passo "Ver atualizações" dos workflows: lê agora o que há por atualizar no host
   * (o mesmo que a verificação de 6 em 6 horas, que cria as atualizações disponíveis) e
   * devolve as que estão em aberto (a versão e os pacotes). Um nó que não responda é erro.
   */
  async checkHostNow(server: ServerConnection) {
    const result = await serverUpdates(
      createProxmoxClient(toProxmoxConnection(server)),
    );
    const failed = result.nodes.find((node) => node.error);
    if (failed) {
      throw new Error(
        `Não consegui ler as atualizações do nó ${failed.node}: ${failed.error}`,
      );
    }
    await this.onServerUpdatesChecked(server, result);
    const open = await this.prisma.appUpdate.findMany({
      where: { hostServerId: server.id, status: { in: OPEN } },
      orderBy: { createdAt: 'desc' },
      include: UPDATE_INCLUDE,
    });
    const view = (update: (typeof open)[number] | undefined) =>
      update
        ? {
            id: update.id,
            status: update.status,
            statusName: STATUS_NAMES[update.status],
            task: update.boardTaskKey,
            available: isAvailable(update),
          }
        : null;
    return {
      result,
      version: view(open.find((update) => update.hostPackages === null)),
      packages: view(open.find((update) => update.hostPackages !== null)),
    };
  }

  /**
   * O passo "Abrir para estudo" dos workflows: as atualizações disponíveis do host (a
   * versão do Proxmox VE e/ou os pacotes, conforme `kinds`; vazio = as duas) ganham a
   * tarefa no projeto do servidor e passam para Espera por estudo.
   */
  async openHostForStudy(
    serverId: string,
    reason: string,
    kinds: HostUpdateKind[] = [],
  ) {
    const wanted = kinds.length ? kinds : HOST_UPDATE_KINDS;
    const available = await this.prisma.appUpdate.findMany({
      where: {
        hostServerId: serverId,
        status: AppUpdateStatus.NEW,
        boardTaskId: null,
      },
      orderBy: { createdAt: 'desc' },
      include: UPDATE_INCLUDE,
    });
    const opened: {
      id: string;
      kind: HostUpdateKind;
      task: string | null;
      text: string;
      hostPackages: number | null;
      toVersion: string;
    }[] = [];
    for (const kind of wanted) {
      const update = available.find((item) => hostUpdateKind(item) === kind);
      if (!update) continue;
      const text = await this.start(update, reason);
      const saved = await this.prisma.appUpdate.findUnique({
        where: { id: update.id },
        select: { boardTaskKey: true, hostPackages: true, toVersion: true },
      });
      opened.push({
        id: update.id,
        kind,
        task: saved?.boardTaskKey ?? null,
        text,
        hostPackages: saved?.hostPackages ?? update.hostPackages,
        toVersion: saved?.toVersion ?? update.toVersion,
      });
    }
    return opened;
  }

  /** Uma versão nova do Proxmox VE: abre-a, ou passa para ela a que está em aberto (de uma versão anterior). */
  private async openHostVersion(
    server: ServerConnection,
    result: ServerUpdates,
    open: AppUpdate | null,
  ): Promise<void> {
    const pve = result.pve!;
    const latest = cleanVersion(pve.to);
    if (open) {
      if (cleanVersion(open.toVersion) === latest) return;
      const newer = newerVersion(open, `${latest} do Proxmox VE`);
      await this.record.save(
        open,
        {
          fromVersion: cleanVersion(pve.from),
          toVersion: latest,
          releaseUrl: PVE_ROADMAP_URL,
          ...newer.data,
        },
        newer.text,
      );
      return;
    }
    const handled = await this.prisma.appUpdate.findMany({
      where: { hostServerId: server.id, hostPackages: null },
      select: { toVersion: true },
    });
    if (handled.some((update) => cleanVersion(update.toVersion) === latest)) {
      return;
    }
    const created = await this.prisma.appUpdate.create({
      data: {
        userId: server.userId,
        hostServerId: server.id,
        serverConnectionId: server.id,
        fromVersion: cleanVersion(pve.from),
        toVersion: latest,
        releaseUrl: PVE_ROADMAP_URL,
      },
    });
    await this.record.save(
      created,
      {},
      `Saiu a versão ${latest} do Proxmox VE (está instalada a ${created.fromVersion}). Fica disponível (um agente abre-a quando a tratar).`,
    );
  }

  // ── Estudo ──────────────────────────────────────────────────────────────

  /**
   * As que se instalam agora: em Ready to update e soltas pelo passo "Instalar e verificar"
   * de um workflow (depois das validações dele). Uma de cada vez por utilizador: não há nenhuma a correr nem por verificar
   * (`busy` são os utilizadores com uma já pedida ao agente).
   */
  async pendingInstalls(busy: Set<string>) {
    const ready = await this.prisma.appUpdate.findMany({
      where: {
        status: AppUpdateStatus.READY,
        // Só a soltada pelo passo "Instalar e verificar" de um workflow (depois das validações).
        workflowCleared: true,
        OR: [
          { installStartedAt: null },
          { installStartedAt: { lt: new Date(Date.now() - INSTALL_AGAIN_MS) } },
        ],
      },
      include: UPDATE_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
    const picked: typeof ready = [];
    const seen = new Set(busy);
    for (const update of ready) {
      if (seen.has(update.userId)) continue;
      seen.add(update.userId);
      const running = await this.prisma.appUpdate.count({
        where: {
          userId: update.userId,
          status: {
            in: [AppUpdateStatus.IN_PROGRESS, AppUpdateStatus.VERIFYING],
          },
        },
      });
      if (!running) picked.push(update);
    }
    return picked;
  }

  /** O pedido ao agente para a instalar (com o servidor do projeto, se tiver). */
  async installRequest(update: UpdateWithAccount): Promise<string> {
    const task = update.boardTaskId
      ? await this.prisma.boardTask.findUnique({
          where: { id: update.boardTaskId },
          select: {
            project: {
              select: { serverConnection: { select: { name: true } } },
            },
          },
        })
      : null;
    return installRequest(update, task?.project.serverConnection?.name ?? null);
  }

  async markInstall(id: string) {
    const update = await this.prisma.appUpdate.findUnique({ where: { id } });
    if (!update) return;
    await this.record.save(
      update,
      { installStartedAt: now() },
      '▶ Está em Ready to update: pedi ao agente para a instalar.',
    );
  }

  /** Depois de o agente acabar: se ficou em Ready to update, não avançou → Waiting for reply. */
  async afterInstall(id: string, reply: string, error?: string) {
    const update = await this.prisma.appUpdate.findUnique({ where: { id } });
    if (!update) return;
    const why = (error ?? reply).trim().slice(0, 600) || 'sem motivo';
    // Ficou parada depois de uma corrida que falhou e o agente não a resolveu.
    if (await pausedInstall(this.prisma, update)) {
      await this.record.save(
        update,
        { status: AppUpdateStatus.FAILED, finishedAt: now() },
        `❌ A instalação falhou e o agente acabou sem a resolver: ${why}`,
      );
      return;
    }
    if (update.status !== AppUpdateStatus.READY) return;
    // Uma peça do Home Assistant instala-se pelo próprio HA (ha_update_install): antes de
    // dizer que não avançou, vê-se já se a versão nova entrou (passa a Verifying).
    if (update.component && update.spec) {
      await this.haComponents.checkPreparedComponents().catch(() => undefined);
      const fresh = await this.prisma.appUpdate.findUnique({ where: { id } });
      if (fresh?.status !== AppUpdateStatus.READY) return;
    }
    await this.record.save(
      update,
      {
        status: AppUpdateStatus.WAITING,
        question: `A instalação não avançou: ${why}. Escolhe: Ready to update (tenta outra vez já), Recheck later ou Cancelled.`,
      },
      `⚠ A instalação não avançou: ${why}`,
    );
  }

  /** Depois de o agente acabar: se não gravou o estudo, fica o aviso. */
  async afterStudy(id: string, error?: string) {
    const update = await this.prisma.appUpdate.findUnique({ where: { id } });
    if (!update || update.studiedAt) return;
    // Voltou à fila a meio (saiu uma versão mais nova): o estudo novo não espera 3 horas.
    if (update.status === AppUpdateStatus.STUDY && !update.studyStartedAt)
      return;
    await this.markStudy(
      id,
      false,
      error ?? 'O agente acabou sem gravar o estudo (update_save_study).',
    );
  }

  /** Começou (Study) ou acabou sem estudo gravado (volta à espera, com o erro). */
  async markStudy(id: string, started: boolean, error?: string) {
    const update = await this.prisma.appUpdate.findUnique({ where: { id } });
    if (!update) return;
    if (started) {
      // Mudada entretanto (ex.: no quadro): o estudo não lhe passa por cima.
      if (update.status !== AppUpdateStatus.STUDY) return;
      await this.record.save(
        update,
        {
          status: AppUpdateStatus.STUDYING,
          studyStartedAt: now(),
          studyError: null,
        },
        '🔎 O agente começou a estudar.',
      );
      return;
    }
    const retries = update.studyRetries + 1;
    const again = retries <= STUDY_RETRIES;
    await this.record.save(
      update,
      {
        status:
          update.status === AppUpdateStatus.STUDYING
            ? AppUpdateStatus.STUDY
            : update.status,
        studyError: error ?? null,
        studyRetries: retries,
        studyStartedAt: now(),
      },
      again
        ? `⚠ O estudo não ficou gravado: ${error ?? 'sem motivo'}. O workflow volta a pedi-lo uma vez.`
        : `⚠ O estudo voltou a falhar: ${error ?? 'sem motivo'}. Para tentar outra vez, corre o workflow à mão.`,
    );
    if (!again) {
      const label = `${updateLabel(await this.prisma.appUpdate.findUniqueOrThrow({ where: { id: update.id }, include: UPDATE_INCLUDE }))} ${update.toVersion}`;
      await this.notifications
        .openUserSubject({
          userId: update.userId,
          subject: `update-study:${update.id}`,
          kind: NotificationKind.AGENT_NOTICE,
          title: `O estudo de ${label} falhou`,
          message: `Falhou duas vezes: ${error ?? 'sem motivo'}. Vê a tarefa em Projetos (o projeto do servidor) e corre o workflow à mão para tentar outra vez.`,
        })
        .catch(() => undefined);
    }
  }

  async requestStudy(userId: string, id: string) {
    const update = await this.get(userId, id);
    if (update.status === AppUpdateStatus.IN_PROGRESS) {
      throw new BadRequestException('Esta atualização está a correr.');
    }
    return update;
  }

  /**
   * O pedido do estudo, com a tentativa de estudo: só os pontos das regras do estudo
   * (versão, notas, issues, idade), que o agente valida com update_check; os da
   * instalação entram na preparação. Fica guardada em Documentos → tentativas.
   */
  async studyBrief(update: UpdateWithAccount): Promise<string> {
    const docs = await updateDocs(this.docs, update, null, null);
    const attempt = await this.attempts.open(update, {
      title: `${updateLabel(update)} ${update.fromVersion} → ${update.toVersion}`,
      before: studyPoints(docs),
      after: [],
      measured: await commonChecks(this.prisma, update),
      docs: specDocsOf(docs),
      fresh: true,
      kind: UpdateAttemptKind.STUDY,
    });
    return (
      `${this.studyRequest(update)}${await nextcloudAppsBrief(update)}\n\n` +
      'TENTATIVA DE ESTUDO (as regras do estudo desta atualização): marca com update_check cada ponto (as notas lidas, quebras, a idade da versão, as issues), com a prova; os que precisam dele ficam por validar e vão na pergunta. Os pontos da instalação (a máquina, o snapshot, o backup recente) não entram aqui: vêm na preparação.\n' +
      `${ATTEMPT_LEGEND}\n${this.attempts.describe(attempt)}`
    );
  }

  /** O pedido que o agente recebe para estudar uma atualização. */
  studyRequest(update: UpdateWithAccount): string {
    return studyRequest(update);
  }

  // ── "Rever mais tarde" (os Agendamentos tratam da data) ────────────────

  /** As que estão em "Rever mais tarde" com data: cada uma tem um agendamento. */

  /** Chegou o dia (o agendamento correu): volta ao estudo. Devolve-a pronta a estudar, ou null. */
  async recheckNow(id: string) {
    const update = await this.prisma.appUpdate.findUnique({ where: { id } });
    if (!update || update.status !== AppUpdateStatus.LATER) return null;
    await this.record.save(
      update,
      {
        status: AppUpdateStatus.STUDY,
        studyStartedAt: null,
        studiedAt: null,
        studyError: null,
        studyRetries: 0,
        recheckAt: null,
      },
      'Chegou o dia de voltar a ver: a atualização volta ao estudo.',
    );
    return update;
  }

  /** A que está em Espera por estudo (para o disparo "Estudar …"), ou null. */
  async studyQueued(id: string) {
    const update = await this.prisma.appUpdate.findUnique({ where: { id } });
    return update?.status === AppUpdateStatus.STUDY ? update : null;
  }

  /** A data mudada (ou tirada) na página Agendamentos. */
  async setRecheckDate(userId: string, id: string, date: Date | null) {
    const update = await this.get(userId, id);
    if (update.status !== AppUpdateStatus.LATER) return;
    if (update.recheckAt?.getTime() === date?.getTime()) return;
    await this.record.save(
      update,
      { recheckAt: date },
      date
        ? `🗓 Data para voltar a ver mudada nos Agendamentos: ${lisbonTime(date)}.`
        : '🗓 Tirada a data para voltar a ver (nos Agendamentos): fica em "Recheck later" até alguém decidir.',
    );
  }

  /** As notas entre a versão instalada e a nova. */
  releaseNotes(
    update: UpdateWithAccount,
    version?: string,
    part?: number,
  ): Promise<string> {
    return releaseNotes(update, version, part);
  }

  /** As issues abertas desde que a versão nova saiu. */
  knownIssues(update: UpdateWithAccount): Promise<string> {
    return knownIssues(update);
  }

  async saveStudy(
    update: UpdateWithAccount,
    input: StudyInput,
  ): Promise<string> {
    // Um estudo não passa por cima do que já se decidiu entretanto (cancelada, para mais
    // tarde, aprovada, a instalar ou já instalada).
    if (!STUDY_SAVE_FROM.includes(update.status)) {
      return `A atualização mudou para ${STATUS_NAMES[update.status]} enquanto estudavas: o estudo não foi gravado. Não mudes o estado; diz ao utilizador o que encontraste.`;
    }
    // Saiu uma versão mais nova a meio do estudo (volta à fila sem hora de início): o
    // estudo que chega é o da antiga e não pode ficar como sendo da nova.
    if (update.status === AppUpdateStatus.STUDY && !update.studyStartedAt) {
      const last = await this.prisma.updateAttempt.findFirst({
        where: { updateId: update.id, kind: UpdateAttemptKind.STUDY },
        orderBy: { startedAt: 'desc' },
        select: { toVersion: true },
      });
      if (last && last.toVersion !== update.toVersion) {
        return `Saiu a versão ${update.toVersion} enquanto estudavas a ${last.toVersion}: o estudo não foi gravado. O estudo da versão nova já está na fila; não mudes o estado.`;
      }
    }
    if (input.next === 'waiting' && !input.question?.trim()) {
      return 'Para pôr em Waiting tens de escrever a pergunta ao utilizador (question).';
    }
    const cleaned = cleanQuestionOptions(input.options);
    if ('error' in cleaned) return cleaned.error;
    if (!input.summary?.trim()) {
      return 'Falta o resumo em linguagem simples (summary): 2 a 4 frases para o utilizador perceber sem saber de informática.';
    }
    const days = Math.round(input.recheckInDays ?? 0);
    if (input.next === 'later' && (days < 1 || days > RECHECK_MAX_DAYS)) {
      return `Para "rever mais tarde" diz daqui a quantos dias (recheckInDays, de 1 a ${RECHECK_MAX_DAYS}).`;
    }
    const updateAfter = input.updateAfter
      ? new Date(`${input.updateAfter.slice(0, 10)}T09:00:00Z`)
      : null;
    if (updateAfter && Number.isNaN(updateAfter.getTime())) {
      return 'updateAfter tem de ser uma data AAAA-MM-DD.';
    }
    const sources = (input.sources ?? [])
      .filter((source) => /^https?:\/\//i.test(source.url ?? ''))
      .map((source) => ({
        title: (source.title || source.url).trim().slice(0, 200),
        url: source.url.trim(),
      }))
      .slice(0, 25);
    // O estudo decide a coluna: install (e recommend) → Ready to update, que o disparo das
    // instalações leva; waiting → Waiting for reply com a pergunta; later → Voltar a
    // estudar mais tarde, na data. Os cuidados (salto major, risco alto, passos à mão,
    // o host) ficam escritos para quem instala.
    const manualSteps = isHostUpdate(update)
      ? []
      : cleanList(input.manualSteps);
    const cautions = [
      isMajorJump(update.fromVersion, update.toVersion)
        ? 'é um salto de versão major'
        : null,
      input.risk === 'high' ? 'o risco é alto' : null,
      isHostUpdate(update)
        ? 'é o host Proxmox (sem snapshot; nunca reiniciar o nó sem ele)'
        : null,
      manualSteps.length ? 'tem passos à mão' : null,
    ].filter((item): item is string => item !== null);
    const status =
      input.next === 'waiting'
        ? AppUpdateStatus.WAITING
        : input.next === 'later'
          ? AppUpdateStatus.LATER
          : AppUpdateStatus.READY;
    const recheckAt =
      status === AppUpdateStatus.LATER ? addDays(now(), days) : null;
    const outcome =
      status === AppUpdateStatus.READY
        ? `Fica em Ready to update: instala-se na próxima volta das instalações.${cautions.length ? ` Cuidados: ${cautions.join('; ')}.` : ''}`
        : status === AppUpdateStatus.WAITING
          ? `Fica à tua espera: ${input.question!.trim()}${cleaned.options?.length ? ` (${cleaned.options.map((option) => option.label).join(' / ')})` : ''}`
          : `Volta a estudar-se a ${lisbonTime(recheckAt!)}.`;
    const newSteps = manualSteps.filter(
      (step) => !update.manualSteps.includes(step),
    );

    const saved = await this.record.save(
      update,
      {
        summary: input.summary.trim(),
        reasonsFor: cleanList(input.reasonsFor),
        reasonsAgainst: cleanList(input.reasonsAgainst),
        study: input.study,
        risk: input.risk,
        recommendation: input.recommendation,
        question:
          status === AppUpdateStatus.WAITING ? input.question!.trim() : null,
        questionOptions:
          status === AppUpdateStatus.WAITING && cleaned.options
            ? (cleaned.options as unknown as Prisma.InputJsonValue)
            : Prisma.DbNull,
        manualSteps,
        updateAfter,
        recheckAt,
        sources: [
          ...new Map(
            [...sourcesOf(update), ...sources].map((source) => [
              source.url,
              source,
            ]),
          ).values(),
        ] as unknown as Prisma.InputJsonValue,
        status,
        studiedAt: now(),
        studyError: null,
        installStartedAt: null,
      },
      [
        `${HEADLINE_ICON[status]} **Estudo feito — risco ${RISK[input.risk]}.** ${input.recommendation}`,
        `🧭 ${outcome}`,
        input.summary.trim(),
      ].join('\n\n'),
      {
        links: true,
        // Adiada depois do estudo é "Voltar a estudar mais tarde" (não a dos 7 dias).
        ...(status === AppUpdateStatus.LATER
          ? { columns: ['recheck', 'later'] as BoardStatus[] }
          : {}),
      },
    );
    if (newSteps.length) await this.record.createStepTasks(saved, newSteps);
    await this.attempts.finishStudy(
      update.id,
      `Estudo feito — risco ${RISK[input.risk]}. ${input.recommendation}`,
    );

    return `Estudo gravado. ${outcome} Não a mudes de coluna nem a instales agora. O relatório está no registo (Documentos)${saved.boardTaskKey ? ` e na tarefa ${saved.boardTaskKey}` : ''}.`;
  }

  async setStatus(
    update: UpdateWithAccount,
    status: 'ready' | 'todo' | 'waiting' | 'later' | 'cancelled',
    comment: string,
    recheckInDays?: number,
    options?: unknown,
    recheckOn?: Date | null,
  ): Promise<string> {
    if (
      update.status === AppUpdateStatus.IN_PROGRESS &&
      !(await pausedInstall(this.prisma, update))
    ) {
      return 'Esta atualização está a correr; espera que acabe.';
    }
    const days = Math.round(recheckInDays ?? 0);
    // Uma data exata (ex.: o lançamento + 7 dias) manda sobre os dias.
    if (status === 'later' && recheckOn) {
      const ahead = recheckOn.getTime() - now().getTime();
      if (ahead <= 0 || ahead > RECHECK_MAX_DAYS * 24 * 60 * 60_000) {
        return `A data de "rever mais tarde" (recheckOn) tem de ser no futuro e até ${RECHECK_MAX_DAYS} dias.`;
      }
    } else if (status === 'later' && (days < 1 || days > RECHECK_MAX_DAYS)) {
      return `Para "rever mais tarde" diz daqui a quantos dias (recheckInDays, de 1 a ${RECHECK_MAX_DAYS}) ou a data (recheckOn).`;
    }
    const cleaned = cleanQuestionOptions(status === 'waiting' ? options : null);
    if ('error' in cleaned) return cleaned.error;
    const next = {
      ready: AppUpdateStatus.READY,
      todo: AppUpdateStatus.READY,
      waiting: AppUpdateStatus.WAITING,
      later: AppUpdateStatus.LATER,
      cancelled: AppUpdateStatus.CANCELLED,
    }[status];
    // As mesmas regras das mudanças no quadro: uma feita ou cancelada não se reabre
    // por aqui, e uma em Verifying só fecha ou passa a esperar por ele.
    if (
      update.status !== AppUpdateStatus.IN_PROGRESS &&
      ((update.status === AppUpdateStatus.CANCELLED &&
        next !== AppUpdateStatus.CANCELLED) ||
        !boardMoveAllowed(update, next))
    ) {
      return `A ${updateLabel(update)} ${update.toVersion} está ${STATUS_NAMES[update.status]}: não passa a ${STATUS_NAMES[next]} por aqui.`;
    }
    const recheckAt =
      next === AppUpdateStatus.LATER
        ? (recheckOn ?? addDays(now(), days))
        : null;
    await this.record.save(
      update,
      {
        status: next,
        recheckAt,
        question: next === AppUpdateStatus.WAITING ? comment : null,
        questionOptions: cleaned.options
          ? (cleaned.options as unknown as Prisma.InputJsonValue)
          : Prisma.DbNull,
        ...(next === AppUpdateStatus.READY ? { installStartedAt: null } : {}),
        ...(next === AppUpdateStatus.CANCELLED ? { finishedAt: now() } : {}),
      },
      `${HEADLINE_ICON[next]} ${comment}${recheckAt ? `\n\n⏸ Volto a ver a ${lisbonTime(recheckAt)}.` : ''}`,
    );
    return `Atualização ${updateLabel(update)} ${update.toVersion} passou a ${next}${recheckAt ? ` (volta ao estudo a ${lisbonTime(recheckAt)})` : ''}.`;
  }

  // ── Disponíveis (vistas pelo MyHomeLab, ainda ninguém as abriu) ─────────

  /** As disponíveis de um utilizador (ou de todos), das mais antigas para as mais novas. */
  async available(userId?: string): Promise<UpdateWithAccount[]> {
    const rows = await this.prisma.appUpdate.findMany({
      where: {
        ...(userId ? { userId } : {}),
        status: AppUpdateStatus.NEW,
        boardTaskId: null,
      },
      include: UPDATE_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(plain);
  }

  /**
   * Um agente abre uma disponível: ganha a tarefa no quadro e o registo e passa para
   * Espera por estudo (o estudo corre na fila de sempre).
   */
  async start(
    update: UpdateWithAccount,
    reason: string,
    by = 'pelo agente',
  ): Promise<string> {
    if (!isAvailable(update)) {
      return `A ${updateLabel(update)} ${update.toVersion} já foi aberta (está ${STATUS_NAMES[update.status]}${update.boardTaskKey ? `, tarefa ${update.boardTaskKey}` : ''}).`;
    }
    const saved = await this.record.save(
      update,
      { status: AppUpdateStatus.STUDY },
      `▶ Aberta ${by}: passa para Espera por estudo.${reason.trim() ? ` ${reason.trim()}` : ''}`,
    );
    return `Abri a ${updateLabel(update)} ${update.toVersion}${saved.boardTaskKey ? ` (tarefa ${saved.boardTaskKey})` : ''}: está em Espera por estudo e o estudo começa daqui a pouco.`;
  }

  /**
   * O cron job das atualizações de uma app: as disponíveis dela (a própria app ou as
   * peças) vão para o quadro, na coluna escolhida — em Espera por estudo seguem o estudo
   * de sempre; em Todo ficam à espera de serem arrastadas. Uma cujo alvo já tem outra em
   * aberto espera que essa feche (vai na volta seguinte). Devolve quantas foram.
   */
  async placeAvailable(
    accountId: string,
    part: UpdatePart,
    options: UpdateCronOptions,
  ): Promise<number> {
    if (!options.board) return 0;
    const available = (await this.available()).filter(
      (update) =>
        update.accountId === accountId && partOfUpdate(update) === part,
    );
    if (!available.length) return 0;
    const project = await this.prisma.project.findFirst({
      where: {
        id: options.projectId ?? '',
        userId: available[0].userId,
        kind: ProjectKind.UPDATES,
      },
      select: { id: true },
    });
    if (!project) {
      throw new Error(
        'O projeto escolhido já não existe ou não é de atualizações: escolhe outro nas opções.',
      );
    }
    const opened = await this.prisma.appUpdate.findMany({
      where: {
        accountId,
        OR: [
          {
            status: {
              in: OPEN.filter((status) => status !== AppUpdateStatus.NEW),
            },
          },
          { status: AppUpdateStatus.NEW, boardTaskId: { not: null } },
        ],
      },
      select: {
        accountId: true,
        hostServerId: true,
        component: true,
        hostPackages: true,
      },
    });
    const busy = new Set(opened.map(updateTarget));
    let placed = 0;
    for (const update of available) {
      const target = updateTarget(update);
      if (busy.has(target)) continue;
      busy.add(target);
      await this.start(update, 'Pelo cron job das atualizações.');
      placed++;
    }
    return placed;
  }

  /**
   * Para recomeçar: as atualizações acabadas (Done, Failed, Cancelled) e o que é só
   * delas — as tentativas e os disparos (em cascata), a tarefa do quadro (com os
   * comentários) e o registo LOG, se nenhuma outra atualização o usa. Com `apply`
   * false só diz o que se apagava. Uma versão que não se instalou volta a aparecer
   * como disponível da próxima vez que se vê a versão.
   */
  async purgeFinished(userId: string, apply: boolean, onlyIds?: string[]) {
    const finished = await this.prisma.appUpdate.findMany({
      where: {
        userId,
        status: { in: PURGEABLE },
        ...(onlyIds ? { id: { in: onlyIds } } : {}),
      },
      include: UPDATE_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
    const ids = finished.map((update) => update.id);
    const logIds = [
      ...new Set(
        finished.map((update) => update.logDocId).filter(Boolean) as string[],
      ),
    ];
    const shared = await this.prisma.appUpdate.findMany({
      where: { logDocId: { in: logIds }, id: { notIn: ids } },
      select: { logDocId: true },
    });
    const docIds = logIds.filter(
      (id) => !shared.some((update) => update.logDocId === id),
    );
    const docs = await this.prisma.doc.findMany({
      where: { id: { in: docIds }, userId },
      select: { id: true, title: true },
    });
    const taskIds = finished
      .map((update) => update.boardTaskId)
      .filter(Boolean) as string[];
    const summary = {
      updates: finished.map((update) => ({
        id: update.id,
        label: updateLabel(update),
        fromVersion: update.fromVersion,
        toVersion: update.toVersion,
        status: update.status,
        task: update.boardTaskKey,
      })),
      tasks: taskIds.length,
      docs: docs.map((doc) => doc.title),
      applied: apply,
    };
    if (!apply || !finished.length) return summary;
    await this.prisma.appUpdate.deleteMany({ where: { id: { in: ids } } });
    // Os avisos delas (o "Falhou", o "Instalado", a pergunta) já não têm a que se referir: fecham.
    await this.notifications
      .resolveUserSubjectPrefixes(
        userId,
        ids.flatMap((id) => [`update-result:${id}:`, `update-waiting:${id}:`]),
      )
      .catch((error: unknown) =>
        this.logger.warn(`Fechar os avisos: ${String(error)}`),
      );
    for (const taskId of taskIds) {
      await this.board
        .removeTask(userId, taskId)
        .catch((error: unknown) =>
          this.logger.warn(`Apagar a tarefa ${taskId}: ${String(error)}`),
        );
    }
    for (const doc of docs) {
      await this.docs
        .remove(userId, doc.id)
        .catch((error: unknown) =>
          this.logger.warn(`Apagar o registo ${doc.id}: ${String(error)}`),
        );
    }
    return summary;
  }

  /** A app foi desligada: as atualizações dela em aberto (não as que estão a correr) ficam canceladas. */
  async cancelForAccount(accountId: string): Promise<void> {
    const open = await this.prisma.appUpdate.findMany({
      where: {
        accountId,
        status: { notIn: [...FINISHED_OR_RUNNING, AppUpdateStatus.FAILED] },
      },
      include: UPDATE_INCLUDE,
    });
    for (const update of open) {
      await this.record.save(
        plain(update),
        { status: AppUpdateStatus.CANCELLED, finishedAt: now() },
        `${HEADLINE_ICON.CANCELLED} A app foi desligada: a atualização ficou cancelada.`,
      );
    }
  }

  queueFirst(update: UpdateWithAccount, reason: string): Promise<string> {
    return this.record.queueFirst(update, reason);
  }

  async addNote(update: UpdateWithAccount, markdown: string): Promise<string> {
    await this.record.save(update, {}, markdown);
    return update.boardTaskKey
      ? `Nota escrita no registo e na tarefa ${update.boardTaskKey}.`
      : 'Nota escrita no registo da atualização (Documentos).';
  }

  // ── Preparar e correr ───────────────────────────────────────────────────

  /**
   * Antes de atualizar. Na primeira chamada (sem checklist) devolve os documentos,
   * os pontos a verificar e as medições do MyHomeLab (factos, não travões). Na
   * segunda, com a checklist, escreve a especificação no registo. O código não
   * decide nada: o agente segue as regras (o que fazer com um ponto que falha,
   * pedir a aprovação, correr com update_run).
   */
  async prepare(
    update: UpdateWithAccount,
    input: PrepareInput,
  ): Promise<string> {
    if (
      FINISHED_OR_RUNNING.includes(update.status) &&
      !(await pausedInstall(this.prisma, update))
    ) {
      return `Esta atualização está ${update.status}; não há nada a preparar.`;
    }
    if (isHaComponent(update))
      return this.haComponents.prepareComponent(update, input);
    const host = isHostUpdate(update);
    // Sem máquina dita, vale a da app (Apps ligadas → Onde corre).
    const guestRef =
      input.guest ??
      (update.account?.guestVmid != null
        ? String(update.account.guestVmid)
        : undefined);
    if (!host && !guestRef) {
      return 'Falta a máquina (guest): o CT ou VM onde a app corre (está no documento de regras da app, secção "Onde corre").';
    }
    const server = host
      ? (update.hostServer ?? 'O servidor desta atualização já não existe.')
      : await this.serverCommands.findServerByName(update.userId, input.server);
    if (typeof server === 'string') return server;
    const found = host ? null : await findGuest(server, guestRef ?? '');
    if (typeof found === 'string') return found;
    const guest = found;
    const where = guest
      ? `no ${guest.label} (${server.name})`
      : `no host do servidor ${server.name} (os comandos correm no próprio Proxmox; não há snapshot)`;
    // Sem SSH ou sem comandos a tentativa abre na mesma: ficam como pontos medidos.
    const commands = (input.commands ?? [])
      .map((command) => command.trim())
      .filter(Boolean);

    const docs = await updateDocs(
      this.docs,
      update,
      server,
      guest ? guest.ref.guest.vmid : null,
    );
    const points = beforePoints(docs);
    const donePoints = afterPoints(docs);
    const steps = await this.record.stepStates(update);
    const unconfirmed = docs.filter((doc) =>
      /a confirmar/i.test(howToUpdate(doc.content)),
    );
    const measured = [
      ...(guest
        ? await codeChecks(this.prisma, update, server, guest.ref)
        : [
            ...(await commonChecks(this.prisma, update)),
            ...(await hostChecks(server)),
          ]),
      ...readinessChecks(server, commands),
    ];
    const attempt = await this.attempts.open(update, {
      title: `${updateLabel(update)} ${update.fromVersion} → ${update.toVersion}`,
      before: points,
      after: donePoints,
      measured,
      docs: specDocsOf(docs),
      fresh: !input.checklist,
    });

    if (!input.checklist) {
      return (
        `Preparar ${updateLabel(update)} ${update.fromVersion} → ${update.toVersion} ${where}. Agora são ${lisbon(new Date())} (hora de Lisboa).` +
        ((
          [AppUpdateStatus.NEW, AppUpdateStatus.STUDY] as AppUpdateStatus[]
        ).includes(update.status)
          ? ' (Ainda não foi estudada.)'
          : '') +
        `\n\n${ATTEMPT_LEGEND}\n${this.attempts.describe(attempt)}\n\n` +
        (steps.length
          ? `PASSOS À MÃO (sub-tarefas no quadro):\n${steps.map((step) => `- ${step.done ? '✅ feito' : '⏳ por fazer'}: ${step.step}${step.key ? ` (${step.key})` : ''}`).join('\n')}\n\n`
          : '') +
        (unconfirmed.length
          ? `⚠ ESTÁ "A CONFIRMAR" EM: ${unconfirmed.map((doc) => doc.title).join(', ')}.\n\n`
          : '') +
        `DOCUMENTOS OBRIGATÓRIOS DESTA ATUALIZAÇÃO (lê tudo, incluindo o "Nunca"):\n` +
        docs
          .map((doc) => `── ${doc.title} (${doc.id}) ──\n${doc.content.trim()}`)
          .join('\n\n') +
        `\n\nValida cada ponto com as tuas ferramentas e marca-o logo com update_check (o número, validated / not_validated / not_applicable / skipped e a prova: o valor que viste; skipped só por pedido direto dele) — ele vê a tentativa a encher em direto. ` +
        'Quando tiveres tudo, chama outra vez update_prepare com os mesmos dados e checklist: [] para escrever a especificação. As regras dizem o que fazer com um ponto não validado; segue-as.'
      );
    }

    await this.attempts.markMany(
      update.id,
      UpdateCheckPhase.BEFORE,
      input.checklist,
      'agent',
    );
    const checks = await attemptChecks(
      this.attempts,
      update.id,
      UpdateCheckPhase.BEFORE,
      [...measured, ...agentChecks(input.checklist)],
    );
    const specDocs = specDocsOf(docs);
    const spec = specText(update, {
      target: guest
        ? `${guest.label} no servidor ${server.name}`
        : `o host do servidor ${server.name} (Proxmox VE)`,
      commands,
      donePoints,
      checks,
      steps,
      specDocs,
    });
    await this.record.save(
      update,
      {
        serverConnectionId: server.id,
        guestVmid: guest ? guest.ref.guest.vmid : null,
        commands,
        commandId: null,
        checks: checks as unknown as Prisma.InputJsonValue,
        spec,
        specDocs: specDocs,
        afterChecks: Prisma.DbNull,
        verifyStartedAt: null,
      },
      `📜 Especificação escrita.\n\n${spec}`,
    );
    return (
      `A especificação ficou no registo.${checklistGaps(checks)}\n` +
      'Segue as regras: se pedirem a aprovação dele, mostra-lhe a especificação (objetivo, máquina, comandos, feito quando, volta atrás, riscos e a checklist) e espera pelo sim numa mensagem dele. ' +
      (guest
        ? 'Depois corres com update_run (o MyHomeLab faz o snapshot, corre os comandos, confirma a versão nova ou volta ao snapshot, e deixa-a em Verifying) — acompanha com update_status.'
        : 'Depois corres com update_run (no host não há snapshot: o MyHomeLab corre os comandos no servidor e confirma a versão nova; se falhar, fica em Failed sem voltar atrás) — acompanha com update_status.')
    );
  }

  /**
   * Correr uma atualização preparada (snapshot, comandos, versão nova, volta ao
   * snapshot se falhar). Em segundo plano. Corre como root os comandos da
   * especificação, por isso só com o sim dele: estar em Ready to update (a aprovação do
   * quadro), uma instalação parada a meio (pausedInstall) ou um pedido dele no chat
   * (`by.direct`, que já passou pelo cartão do update_run ou pelo modo Auto).
   */
  async run(
    update: UpdateWithAccount,
    input: { snapshot?: boolean },
    by: { agentKey: string; turnId: string; direct?: boolean },
  ): Promise<string> {
    if (isHaComponent(update)) {
      return 'É uma peça do Home Assistant: instala-se pelo próprio Home Assistant, com ha_update_install (action install, a entidade da tarefa; backup true só nos add-ons e no OS).';
    }
    const paused = await pausedInstall(this.prisma, update);
    if (paused && paused.runs >= INSTALL_RUNS) {
      return `Já correu ${paused.runs} vezes, o máximo. Passa-a para Waiting for reply (update_set_status waiting) com o que falhou, a causa provável, o que já tentaste e as opções.`;
    }
    if (!paused && FINISHED_OR_RUNNING.includes(update.status)) {
      return `Esta atualização está ${update.status}.`;
    }
    if (!paused && !by.direct && update.status !== AppUpdateStatus.READY) {
      return `Esta atualização está ${update.status}, não em Ready to update: só corre com o sim dele (ele passa-a para Ready to update, ou pede-a no chat).`;
    }
    const host = isHostUpdate(update);
    if (
      !update.serverConnectionId ||
      (!host && update.guestVmid === null) ||
      !update.commands.length
    ) {
      return 'Ainda não foi preparada (falta a máquina e os comandos): usa update_prepare.';
    }
    const attempt = await this.attempts.current(update.id);
    if (attempt && attempt.toVersion !== update.toVersion) {
      return `Saiu a versão ${update.toVersion} entretanto (a preparação era para a ${attempt.toVersion}): prepara outra vez com update_prepare.`;
    }
    const server = await this.prisma.serverConnection.findUnique({
      where: { id: update.serverConnectionId },
    });
    if (!server) return 'O servidor desta atualização já não existe.';
    const row = await this.serverCommands.requestUpdate(update.userId, server, {
      command: update.commands.join('\n'),
      reason: `Atualizar ${updateLabel(update)} ${update.fromVersion} → ${update.toVersion}`,
      requestedBy: by.agentKey,
      turnId: by.turnId,
      updateId: update.id,
    });
    const running = await this.prisma.serverCommand.update({
      where: { id: row.id },
      data: { status: 'RUNNING', decidedAt: now() },
    });
    // Já em curso antes de responder: um segundo update_run não a corre outra vez.
    await this.prisma.appUpdate.update({
      where: { id: update.id },
      data: {
        commandId: running.id,
        status: AppUpdateStatus.IN_PROGRESS,
        startedAt: now(),
      },
    });
    await this.attempts.follow({
      ...update,
      status: AppUpdateStatus.IN_PROGRESS,
    });
    void this.runner
      .runApproved(running, {
        snapshot: !host && (input.snapshot ?? true),
      })
      .catch(async (error: unknown) => {
        const why = error instanceof Error ? error.message : String(error);
        await this.serverCommands
          .finishUpdate(running.id, false, why)
          .catch(() => undefined);
        // Um erro fora da corrida (antes do snapshot, a ligação): não fica em In progress
        // para sempre (isso pára a fila), fica Failed e ele recebe o aviso.
        const stuck = await this.prisma.appUpdate.findUnique({
          where: { id: update.id },
        });
        if (stuck?.status === AppUpdateStatus.IN_PROGRESS)
          await this.record.save(
            stuck,
            { status: AppUpdateStatus.FAILED, finishedAt: now() },
            `❌ A corrida parou com um erro: ${why.slice(0, 600)}`,
          );
      });
    return `A atualizar em segundo plano (registo ${running.code}${host ? ', no host, sem snapshot' : input.snapshot === false ? ', sem snapshot' : ''}). Acompanha com update_status; no fim fica em Verifying e verificas com update_verify.`;
  }

  /** As peças do Home Assistant: ver HaComponentsService. */
  checkHomeAssistantComponents(
    account: ConnectedAccount,
    items?: HaUpdateItem[],
  ): Promise<void> {
    return this.haComponents.checkHomeAssistantComponents(account, items);
  }

  /** As apps dentro do Nextcloud: ver NextcloudAppsService. */
  checkNextcloudApps(account: ConnectedAccount): Promise<void> {
    return this.nextcloudApps.checkNextcloudApps(account);
  }

  /** As contas com peças preparadas ou à espera: vê-se mais vezes se já foram instaladas. */
  checkPreparedComponents(): Promise<void> {
    return this.haComponents.checkPreparedComponents();
  }

  /**
   * O "depois de atualizar". Sem checklist devolve os pontos (os da especificação)
   * e os documentos; com ela grava a prova de cada ponto no registo. O agente
   * decide se ficou feito (done) ou se há um problema para o utilizador.
   */
  async verify(
    update: UpdateWithAccount,
    input: {
      checklist?: { point: string; ok: boolean; evidence: string }[];
      done?: boolean;
      note?: string;
    },
  ): Promise<string> {
    if (update.status !== AppUpdateStatus.VERIFYING) {
      return `Esta atualização está ${update.status}; só se verifica depois de instalada (VERIFYING).`;
    }
    const server = update.serverConnectionId
      ? await this.prisma.serverConnection.findUnique({
          where: { id: update.serverConnectionId },
        })
      : null;
    const docs = await updateDocs(this.docs, update, server, update.guestVmid);
    const points = afterPoints(docs);
    const attempt = await this.attempts.current(update.id);
    if (!input.checklist) {
      return (
        `Verificar ${updateLabel(update)} ${update.fromVersion} → ${update.toVersion} (instalada).\n\n` +
        (attempt
          ? `${ATTEMPT_LEGEND}\n${this.attempts.describe(attempt)}\n\n`
          : `FEITO QUANDO (${points.length}), cada um com a prova:\n${points.map((point) => `- ${point}`).join('\n') || '- (nenhum escrito nos documentos)'}\n\n`) +
        `DOCUMENTOS:\n${docs.map((doc) => `── ${doc.title} (${doc.id}) ──\n${doc.content.trim()}`).join('\n\n')}\n\n` +
        'Verifica cada ponto (só leituras) e marca-o com update_check (os do "depois"); no fim chama update_verify outra vez com a checklist [{ point, ok, evidence }] (ou checklist: [] se já marcaste tudo), ' +
        'done: true se ficou tudo bem, ou done: false e a nota com o problema (e diz ao utilizador o que propões: corrigir ou voltar ao snapshot). ' +
        'Um ponto que nenhuma ferramenta tua consegue ver (ex.: abrir a interface) marca-se not_applicable com o porquê e não impede o done: true; done: false só quando algo está mesmo mal.'
      );
    }
    await this.attempts.markMany(
      update.id,
      UpdateCheckPhase.AFTER,
      input.checklist,
      'agent',
    );
    const checks = await attemptChecks(
      this.attempts,
      update.id,
      UpdateCheckPhase.AFTER,
      input.checklist.map((item) => ({
        point: item.point.trim(),
        ok: Boolean(item.ok) && Boolean(item.evidence?.trim()),
        evidence: item.evidence?.trim() || 'sem prova',
        source: 'agent',
      })),
    );
    const done = Boolean(input.done);
    // Não fica feita com pontos do "depois" por marcar: o agente marca-os primeiro.
    const pending = checks.filter(
      (check) => check.evidence === PENDING_EVIDENCE,
    );
    if (done && pending.length) {
      return (
        `Ainda há ${pending.length} pontos do "depois" por validar: ${pending.map((check) => check.point).join(' · ')}. ` +
        'Marca cada um com update_check (com a prova, ou not_applicable com o porquê) e chama update_verify outra vez com checklist: [] e done: true.'
      );
    }
    await this.record.save(
      update,
      {
        afterChecks: checks as unknown as Prisma.InputJsonValue,
        // Com um problema não fica em Verifying (isso pára a fila): passa a Waiting for
        // reply, e a pergunta vai para as notificações dele.
        ...(done
          ? { status: AppUpdateStatus.DONE, finishedAt: now() }
          : {
              status: AppUpdateStatus.WAITING,
              question: verifyQuestion(
                update,
                input.note?.trim() || 'vê o registo da verificação',
              ),
            }),
      },
      `${done ? '🎉 Verificado — ficou tudo bem.' : '⚠ Verificado — há um problema.'}${input.note?.trim() ? ` ${input.note.trim()}` : ''}\n\n${describeChecks(checks)}`,
    );
    return done
      ? 'Verificação gravada no registo; a atualização ficou feita (Done).'
      : 'Verificação gravada; a atualização passou a Waiting for reply com o problema (a pergunta foi para as notificações dele). Diz ao utilizador o problema e o que propões (corrigir ou voltar ao snapshot).';
  }

  /** A verificação não chegou ao fim (sem agente, erro, ou o agente acabou sem update_verify): Waiting for reply. */
  async verifyStalled(id: string, why: string) {
    const update = await this.prisma.appUpdate.findUnique({
      where: { id },
      include: UPDATE_INCLUDE,
    });
    if (update?.status !== AppUpdateStatus.VERIFYING) return;
    await this.record.save(
      update,
      {
        status: AppUpdateStatus.WAITING,
        question: verifyQuestion(
          update,
          `a verificação não acabou (${why.slice(0, 400)})`,
        ),
      },
      `⚠ A verificação não acabou: ${why.slice(0, 600)}`,
    );
  }

  /** Um ponto da tentativa em curso, validado (ou não) pelo agente: update_check. */
  check(
    update: UpdateWithAccount,
    input: { point: number; state: CheckState; evidence: string },
    by: string,
  ): Promise<string> {
    return this.attempts.mark(
      update.id,
      { position: input.point, state: input.state, evidence: input.evidence },
      by,
    );
  }

  /** O agente pára sem atualizar: a tentativa fica guardada (falhada) e no registo. */
  async closeAttempt(
    update: UpdateWithAccount,
    reason: string,
  ): Promise<string> {
    const text = await this.attempts.close(update.id, reason);
    if (!text.startsWith('Tentativa')) return text;
    await this.addNote(update, `⛔ ${text.split(' (')[0]}: ${reason.trim()}`);
    return (
      `${text}
` +
      'Se o que faltou era uma regra que não havia (ou que estava pouco clara), propõe uma versão nova do documento da app (docs_propose com o documento dela: um ponto em "Antes de instalar" ou "Depois de instalar", ou o facto em "Onde corre"). Não cries documentos novos para isto.'
    );
  }

  /** As instaladas por verificar (o agendador põe o agente a verificar cada uma uma vez). */
  pendingVerifications() {
    return this.prisma.appUpdate.findMany({
      where: { status: AppUpdateStatus.VERIFYING, verifyStartedAt: null },
      include: UPDATE_INCLUDE,
      orderBy: { updatedAt: 'asc' },
      take: 5,
    });
  }

  async markVerify(id: string) {
    await this.prisma.appUpdate.update({
      where: { id },
      data: { verifyStartedAt: now() },
    });
  }

  /** O pedido que o agente recebe para verificar uma atualização instalada. */
  verifyRequest(update: AppUpdate): string {
    return (
      `A atualização ${update.id} (${update.fromVersion} → ${update.toVersion}) foi instalada e está em Verifying. ` +
      'Verifica o "feito quando" da especificação com update_verify: primeiro sem checklist para veres os pontos, ' +
      'depois com a prova de cada um. Só leituras e o backup novo; não mudes mais nada.'
    );
  }

  /**
   * O utilizador (ou um agente) mudou a tarefa para uma coluna com ligação às atualizações
   * (as definições do projeto): a atualização faz o que a ligação diz — voltar ao estudo,
   * pronta, à espera, rever mais tarde (o dia é o prazo da tarefa) ou cancelada. Numa
   * coluna sem ligação não acontece nada; os workflows mexem como "MyHomeLab" e também não.
   */
  private async onBoardMove(
    change: Parameters<StateListener>[0],
  ): Promise<void> {
    if (!change.updateId || change.actor === 'MyHomeLab' || !change.toKey)
      return;
    const wanted = FROM_BOARD[change.toKey as BoardStatus];
    const update = await this.prisma.appUpdate.findUnique({
      where: { id: change.updateId },
    });
    if (!update || wanted === update.status) return;
    // Ready to update instala-se: só ele põe lá a tarefa. Um agente que a arraste
    // (pelo board_update) vê-a voltar para trás; ele aprova na tarefa ou no cartão.
    const agentApproving =
      wanted === AppUpdateStatus.READY && change.actor !== 'user';
    if (!wanted) return;
    // Uma mudança que não se pode fazer daqui: a tarefa volta à coluna de onde veio.
    if (agentApproving || !boardMoveAllowed(update, wanted)) {
      await this.board
        .updateTask(
          update.userId,
          change.taskId,
          { stateId: change.fromStateId },
          'MyHomeLab',
        )
        .catch(() => undefined);
      await this.record.save(
        update,
        {},
        agentApproving
          ? `🖐 Só tu aprovas uma instalação: ${change.actor} pôs a tarefa em "${change.toKey}" e ela voltou para trás.`
          : `🖐 Não se pode mudar para "${change.toKey}" agora (está em ${STATUS_NAMES[update.status]}): voltou para trás.`,
      );
      return;
    }
    const recheckAt =
      wanted === AppUpdateStatus.LATER
        ? change.dueDate && change.dueDate > now()
          ? change.dueDate
          : addDays(now(), 7)
        : null;
    // Instala-se uma de cada vez: se outra está a correr, fica dito que esta espera por ela.
    const ahead =
      wanted === AppUpdateStatus.READY
        ? await this.prisma.appUpdate.findFirst({
            where: {
              userId: update.userId,
              id: { not: update.id },
              OR: [
                {
                  status: {
                    in: [
                      AppUpdateStatus.IN_PROGRESS,
                      AppUpdateStatus.VERIFYING,
                    ],
                  },
                },
                {
                  status: AppUpdateStatus.READY,
                  installStartedAt: { not: null },
                },
              ],
            },
            include: UPDATE_INCLUDE,
          })
        : null;
    const queued = ahead
      ? `\n\n⏳ Na fila: instala-se quando acabar ${ahead.boardTaskKey ?? updateLabel(ahead)} (${updateLabel(ahead)} ${ahead.toVersion}). Uma de cada vez.`
      : '';
    await this.record.save(
      update,
      {
        status: wanted,
        recheckAt,
        ...(wanted === AppUpdateStatus.READY ? { installStartedAt: null } : {}),
        ...(wanted === AppUpdateStatus.STUDY
          ? {
              studyStartedAt: null,
              studiedAt: null,
              studyError: null,
              studyRetries: 0,
            }
          : {}),
        ...(wanted === AppUpdateStatus.CANCELLED ||
        wanted === AppUpdateStatus.DONE
          ? { finishedAt: now() }
          : {}),
        ...(wanted === AppUpdateStatus.VERIFYING
          ? { verifyStartedAt: null }
          : {}),
      },
      `🖐 Mudada no quadro para ${STATUS_NAMES[wanted]}${recheckAt ? ` (volto a ver a ${lisbonTime(recheckAt)})` : ''}.${queued}`,
    );
  }

  describeStatus(update: UpdateWithAccount): string {
    return describeStatus(update);
  }

  /**
   * O estado para o agente (update_status). Com os comandos a correr, espera até um
   * minuto que acabem, para ele não perguntar sem parar; numa corrida que falhou,
   * diz-lhe o que pode fazer.
   */
  async statusForAgent(update: UpdateWithAccount): Promise<string> {
    let current = update;
    for (let waited = 0; waited < STATUS_WAIT_MS; waited += STATUS_POLL_MS) {
      if (current.status !== AppUpdateStatus.IN_PROGRESS || !current.commandId)
        break;
      const command = await this.prisma.serverCommand.findUnique({
        where: { id: current.commandId },
        select: { status: true },
      });
      if (command?.status !== 'RUNNING') break;
      await new Promise((resolve) => setTimeout(resolve, STATUS_POLL_MS));
      const fresh = await this.prisma.appUpdate.findUnique({
        where: { id: update.id },
        include: UPDATE_INCLUDE,
      });
      if (!fresh) break;
      current = plain(fresh);
    }
    const paused = await pausedInstall(this.prisma, current);
    return (
      describeStatus(current) +
      (paused
        ? `\n\n⏸ A corrida ${paused.runs} de ${INSTALL_RUNS} falhou e voltou ao snapshot (vê o Resultado). Segue "Quando falha": percebe a causa (o erro, o log, as issues). ${paused.runs < INSTALL_RUNS ? 'Se for simples e seguro, corrige o documento da app, update_prepare com os comandos corrigidos e update_run outra vez. ' : ''}Se não, update_set_status waiting com o que falhou, a causa provável, o que tentaste e as opções.`
        : '')
    );
  }

  private async ownedAccount(userId: string, id: string) {
    const account = await this.prisma.connectedAccount.findFirst({
      where: { id, userId },
    });
    if (!account) throw new NotFoundException('App não encontrada');
    return account;
  }
}
