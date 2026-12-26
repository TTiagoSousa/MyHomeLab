import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  AppUpdateStatus,
  ConnectionProvider,
  Prisma,
  WorkflowRunStatus,
} from 'src/generated/prisma/client/client';
import { partsOf, partsWhere } from './helpers/updateParts';
import { createProxmoxClient } from 'src/proxmox/proxmox.client';
import { toProxmoxConnection } from 'src/server-connection/server-connection.service';
import { AppUpdateService } from './app-update.service';
import { UpdateRecordService } from './update-record.service';
import {
  OPEN,
  STATUS_NAMES,
  STUDY_RETRIES,
  UPDATE_INCLUDE,
} from './app-update.constants';
import { UpdateWithAccount } from './app-update.types';
import { isHostUpdate, plain, updateLabel } from './helpers/updateFields';
import { updateTarget } from './helpers/updateTarget';
import { isMajorJump } from './helpers/updateChecks';
import { inWindow, nextWindowStart } from './helpers/installWindow';
import { now } from './helpers/updateDates';

/** Que atualizações um workflow trata: as do próprio Proxmox ou as das apps. */
export interface UpdateFilter {
  target: 'host' | 'apps';
  serverIds: string[];
  accountIds: string[];
  /** Só as apps deste tipo (ex.: HOME_ASSISTANT); vazio = todas. */
  providers?: string[];
  /** Que partes das apps (helpers/updateParts); vazio = a própria app. */
  parts?: string[];
}

/** As apps (e as partes delas) que um filtro de workflow apanha. */
export function appsWhere(filter: UpdateFilter): Prisma.AppUpdateWhereInput {
  return {
    ...partsWhere(partsOf(filter.parts ?? [])),
    accountId: filter.accountIds.length
      ? { in: filter.accountIds }
      : { not: null },
    ...(filter.providers?.length
      ? {
          account: {
            provider: { in: filter.providers as ConnectionProvider[] },
          },
        }
      : {}),
  };
}

/** As regras das validações, no passo "Validações" do workflow. */
export interface CheckRules {
  /** "02:00-06:00" (hora de Lisboa); vazio = qualquer hora. */
  window: string;
  minFreeGb: number;
  kernelApproval: boolean;
  pveApproval: boolean;
  majorApproval: boolean;
}

export interface UpdateCheck {
  name: string;
  ok: boolean;
  detail: string;
}

const OPEN_RUN: WorkflowRunStatus[] = [
  WorkflowRunStatus.QUEUED,
  WorkflowRunStatus.RUNNING,
  WorkflowRunStatus.WAITING,
];
/** As que um workflow pega: à espera do estudo, a estudar, à espera dele ou prontas. */
const TAKEN: AppUpdateStatus[] = [
  AppUpdateStatus.STUDY,
  AppUpdateStatus.STUDYING,
  AppUpdateStatus.WAITING,
  AppUpdateStatus.READY,
];
const KERNEL = /^(proxmox|pve)-kernel-/;
const GIB = 1024 ** 3;

/**
 * As atualizações vistas pelos workflows "Atualizar o Proxmox" e "Atualizar uma app": o
 * estudo, a pergunta e a instalação continuam a ser os de sempre (o agente estuda, o
 * MyHomeLab instala e verifica); o workflow pega numa, espera por cada fase e só a deixa
 * instalar depois das validações dele.
 */
/** As que não se pegam de uma coluna: a instalar, a verificar ou acabadas. */
const NOT_FROM_COLUMN: AppUpdateStatus[] = [
  AppUpdateStatus.IN_PROGRESS,
  AppUpdateStatus.VERIFYING,
  AppUpdateStatus.DONE,
  AppUpdateStatus.CANCELLED,
];

@Injectable()
export class UpdateWorkflowService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly record: UpdateRecordService,
    private readonly updates: AppUpdateService,
  ) {}

  /**
   * A próxima a tratar (primeiro as que este workflow já tratava): fica marcada com o
   * workflow e a execução. Nenhuma → null.
   */
  async claimNext(
    userId: string,
    workflow: { id: string; name: string },
    runId: string,
    filter: UpdateFilter,
  ): Promise<UpdateWithAccount | null> {
    const where: Prisma.AppUpdateWhereInput = {
      userId,
      boardTaskId: { not: null },
      // Em "Rever mais tarde", só quando chega a data (volta ao estudo ao ser pegada).
      AND: [
        {
          OR: [
            { status: { in: TAKEN } },
            { status: AppUpdateStatus.LATER, recheckAt: { lte: now() } },
          ],
        },
      ],
      ...(filter.target === 'host'
        ? {
            hostServerId: filter.serverIds.length
              ? { in: filter.serverIds }
              : { not: null },
          }
        : appsWhere(filter)),
    };
    const candidates = await this.prisma.appUpdate.findMany({
      where,
      include: UPDATE_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
    const free = await this.notTaken(candidates, workflow.id, runId, true);
    const picked =
      free.find((update) => update.workflowId === workflow.id) ?? free[0];
    if (!picked) return null;
    if (picked.status === AppUpdateStatus.LATER) {
      await this.updates.recheckNow(picked.id);
    }
    return this.claim(
      picked.status === AppUpdateStatus.LATER
        ? await this.get(userId, picked.id)
        : picked,
      workflow,
      runId,
    );
  }

  /**
   * "Pegar a próxima da coluna": a primeira tarefa de atualização na coluna escolhida (pela
   * ordem do quadro), que nenhuma outra execução esteja a tratar. É a coluna que manda:
   * as que estão a instalar, a verificar ou acabadas ficam de fora. Nenhuma → null.
   */
  async claimFromColumn(
    userId: string,
    workflow: { id: string; name: string },
    runId: string,
    stateId: string,
  ): Promise<UpdateWithAccount | null> {
    const [picked] = await this.freeInColumn(
      userId,
      workflow.id,
      runId,
      stateId,
    );
    return picked ? this.claim(picked, workflow, runId) : null;
  }

  /** Quantas a "Pegar a próxima da coluna" ainda pegaria (o "Tem mais na coluna?"). */
  async countInColumn(
    userId: string,
    workflowId: string,
    runId: string,
    stateId: string,
  ): Promise<number> {
    return (await this.freeInColumn(userId, workflowId, runId, stateId)).length;
  }

  /** As atualizações da coluna, pela ordem do quadro, que nenhuma outra execução está a tratar. */
  private async freeInColumn(
    userId: string,
    workflowId: string,
    runId: string,
    stateId: string,
  ): Promise<UpdateWithAccount[]> {
    const tasks = await this.prisma.boardTask.findMany({
      where: { stateId, updateId: { not: null }, project: { userId } },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: { updateId: true },
    });
    const ids = tasks.map((task) => task.updateId as string);
    if (!ids.length) return [];
    // As que esta volta (ou as voltas antes dela, pelo "Recomeçar") já pegou e deixou ficar
    // na coluna (ex.: à espera do backup) não voltam a ser pegadas até à próxima execução.
    const seen = await this.restartChain(runId);
    const updates = await this.prisma.appUpdate.findMany({
      where: {
        userId,
        id: { in: ids },
        status: { notIn: NOT_FROM_COLUMN },
        OR: [{ workflowRunId: null }, { workflowRunId: { notIn: seen } }],
      },
      include: UPDATE_INCLUDE,
    });
    const free = await this.notTaken(updates, workflowId, runId, false);
    return ids
      .map((id) => free.find((update) => update.id === id))
      .filter((update): update is UpdateWithAccount => Boolean(update));
  }

  /** Esta execução e as que a antecederam pelo "Recomeçar o workflow" (até 60). */
  private async restartChain(runId: string): Promise<string[]> {
    const chain = [runId];
    let current: string | null = runId;
    while (current && chain.length < 60) {
      const run: { triggerData: unknown } | null =
        await this.prisma.workflowRun.findUnique({
          where: { id: current },
          select: { triggerData: true },
        });
      const from = (run?.triggerData as { restartedFrom?: unknown } | null)
        ?.restartedFrom;
      current = typeof from === 'string' && !chain.includes(from) ? from : null;
      if (current) chain.push(current);
    }
    return chain;
  }

  /** Fica marcada com o workflow e a execução (no registo, da primeira vez). */
  private claim(
    update: UpdateWithAccount,
    workflow: { id: string; name: string },
    runId: string,
  ) {
    return this.record.save(
      update,
      { workflowId: workflow.id, workflowRunId: runId },
      update.workflowId !== workflow.id
        ? `🧭 O workflow «${workflow.name}» trata desta atualização.`
        : undefined,
    );
  }

  /**
   * As que nenhuma outra execução aberta está a tratar (e, com `othersHold`, que nenhum
   * outro workflow ligado já tem).
   */
  private async notTaken(
    candidates: UpdateWithAccount[],
    workflowId: string,
    runId: string,
    othersHold: boolean,
  ): Promise<UpdateWithAccount[]> {
    const runIds = candidates
      .map((update) => update.workflowRunId)
      .filter((id): id is string => Boolean(id) && id !== runId);
    const openRuns = new Set(
      (
        await this.prisma.workflowRun.findMany({
          where: { id: { in: runIds }, status: { in: OPEN_RUN } },
          select: { id: true },
        })
      ).map((run) => run.id),
    );
    const otherIds = candidates
      .map((update) => update.workflowId)
      .filter((id): id is string => Boolean(id) && id !== workflowId);
    const otherWorkflows = new Set(
      (
        await this.prisma.workflow.findMany({
          where: { id: { in: otherIds }, enabled: true },
          select: { id: true },
        })
      ).map((item) => item.id),
    );
    return candidates.filter(
      (update) =>
        !(update.status === AppUpdateStatus.READY && update.workflowCleared) &&
        !(update.workflowRunId && openRuns.has(update.workflowRunId)) &&
        !(
          othersHold &&
          update.workflowId &&
          otherWorkflows.has(update.workflowId)
        ),
    );
  }

  async get(userId: string, id: string): Promise<UpdateWithAccount> {
    const update = await this.prisma.appUpdate.findFirst({
      where: { id, userId },
      include: UPDATE_INCLUDE,
    });
    if (!update) throw new Error('Esta atualização já não existe.');
    return update;
  }

  /** Por onde o workflow segue com ela agora: estudar, decidir (ele) ou validar. */
  phaseOf(update: UpdateWithAccount): 'estudar' | 'decidir' | 'validar' {
    if (update.status === AppUpdateStatus.WAITING) return 'decidir';
    if (update.status === AppUpdateStatus.READY) return 'validar';
    return 'estudar';
  }

  /** Como acabou o estudo; null enquanto está à espera dele ou a estudar. */
  studyOutcome(update: UpdateWithAccount) {
    switch (update.status) {
      case AppUpdateStatus.STUDY:
      case AppUpdateStatus.STUDYING:
        return update.studyError && update.studyRetries > STUDY_RETRIES
          ? 'falhou'
          : null;
      case AppUpdateStatus.CANCELLED:
        return 'cancelada';
      // A versão é recente demais (ou ficou para mais tarde): volta sozinha ao estudo na data.
      case AppUpdateStatus.LATER:
        return 'maisTarde';
      // Estudo feito, ou alguém já a mudou de coluna entretanto: este passo acabou.
      default:
        return 'feito';
    }
  }

  /** A decisão dele; null enquanto espera (a conversa na tarefa não muda o estado). */
  decisionOutcome(update: UpdateWithAccount) {
    switch (update.status) {
      case AppUpdateStatus.WAITING:
        return null;
      case AppUpdateStatus.READY:
        return 'aprovou';
      case AppUpdateStatus.LATER:
        return 'maisTarde';
      case AppUpdateStatus.CANCELLED:
        return 'recusou';
      default:
        return 'outro';
    }
  }

  /** Como acabou a instalação; null enquanto instala ou verifica. */
  installOutcome(update: UpdateWithAccount) {
    switch (update.status) {
      case AppUpdateStatus.DONE:
        return 'feito';
      case AppUpdateStatus.WAITING:
        return 'precisaDeTi';
      case AppUpdateStatus.FAILED:
      case AppUpdateStatus.CANCELLED:
      case AppUpdateStatus.LATER:
        return 'falhou';
      default:
        return null;
    }
  }

  /**
   * O estudo desistiu (falhou as vezes todas) e ele correu o workflow à mão: volta à fila
   * de estudo, com as tentativas a zero, e o agente estuda daqui a pouco.
   */
  async retryStudy(update: UpdateWithAccount) {
    await this.record.save(
      update,
      {
        studyRetries: 0,
        studyError: null,
        studyStartedAt: null,
        status: AppUpdateStatus.STUDY,
      },
      `🔁 Corrido à mão no workflow: o estudo volta à fila (antes falhou: ${update.studyError ?? 'sem motivo'}).`,
    );
  }

  /**
   * O passo "Estudar" com uma atualização que não está à espera do estudo (pegada de uma
   * coluna qualquer, ou já estudada): volta a estudar-se. A instalar ou acabada → null
   * com o motivo.
   */
  async queueStudy(update: UpdateWithAccount): Promise<string | null> {
    if (
      update.status === AppUpdateStatus.STUDY ||
      update.status === AppUpdateStatus.STUDYING
    ) {
      return null;
    }
    if (NOT_FROM_COLUMN.includes(update.status)) {
      return `está ${STATUS_NAMES[update.status]}: não se estuda agora`;
    }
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
      '📚 O workflow pediu o estudo desta atualização.',
    );
    return null;
  }

  /** Passa a pergunta para ele (Waiting for reply, com a notificação de sempre). */
  async ask(update: UpdateWithAccount, question: string) {
    if (update.status === AppUpdateStatus.WAITING) return;
    await this.updates.setStatus(update, 'waiting', question);
  }

  /**
   * As validações antes de instalar. Fora da janela devolve `waitUntil` (o passo espera
   * por ela e valida outra vez). A aprovação dele (`approvedAt`) vale para o kernel, a
   * versão nova do Proxmox VE e os saltos major.
   */
  async check(
    update: UpdateWithAccount,
    rules: CheckRules,
  ): Promise<{ checks: UpdateCheck[]; waitUntil?: Date }> {
    if (!inWindow(rules.window, now())) {
      return {
        checks: [],
        waitUntil: nextWindowStart(rules.window, now()),
      };
    }
    const approved = Boolean(update.approvedAt);
    const checks: UpdateCheck[] = [];
    const busy = await this.prisma.appUpdate.count({
      where: {
        userId: update.userId,
        id: { not: update.id },
        status: {
          in: [AppUpdateStatus.IN_PROGRESS, AppUpdateStatus.VERIFYING],
        },
      },
    });
    checks.push({
      name: 'Nenhuma outra atualização a instalar',
      ok: busy === 0,
      detail: busy ? `${busy} a instalar ou a verificar` : 'nenhuma',
    });
    if (rules.window.trim()) {
      checks.push({
        name: 'Dentro da janela',
        ok: true,
        detail: rules.window.trim(),
      });
    }
    if (isHostUpdate(update)) {
      checks.push(...(await this.hostChecks(update, rules, approved)));
    } else if (rules.majorApproval) {
      const major = isMajorJump(update.fromVersion, update.toVersion);
      checks.push({
        name: 'Salto major aprovado por ti',
        ok: !major || approved,
        detail: major
          ? approved
            ? `${update.fromVersion} → ${update.toVersion}, aprovado`
            : `${update.fromVersion} → ${update.toVersion}: precisa da tua aprovação`
          : 'não é major',
      });
    }
    return { checks };
  }

  private async hostChecks(
    update: UpdateWithAccount,
    rules: CheckRules,
    approved: boolean,
  ): Promise<UpdateCheck[]> {
    if (!update.hostServer)
      return [
        { name: 'Servidor', ok: false, detail: 'o servidor já não existe' },
      ];
    const client = createProxmoxClient(toProxmoxConnection(update.hostServer));
    const checks: UpdateCheck[] = [];
    const nodes = await client.listNodes();
    let kernel = false;
    for (const { node } of nodes) {
      const tasks = await client.runningTasks(node).catch((error: unknown) => {
        checks.push({
          name: `Backups no nó ${node}`,
          ok: false,
          detail: `não consegui ver as tarefas: ${error instanceof Error ? error.message : String(error)}`,
        });
        return null;
      });
      if (tasks) {
        const backups = tasks.filter((task) => task.type === 'vzdump');
        checks.push({
          name: `Nenhum backup a correr (${node})`,
          ok: !backups.length,
          detail: backups.length
            ? `${backups.length} backup(s) a correr`
            : 'nenhum',
        });
      }
      const status = await client.nodeStatus(node);
      const freeGb = status.rootfs
        ? Math.round(((status.rootfs.total - status.rootfs.used) / GIB) * 10) /
          10
        : null;
      checks.push({
        name: `Espaço livre no disco do sistema (${node})`,
        ok: freeGb !== null && freeGb >= rules.minFreeGb,
        detail:
          freeGb === null
            ? 'não consegui ler'
            : `${freeGb} GB livres (mínimo ${rules.minFreeGb} GB)`,
      });
      const packages = await client
        .aptUpdates(node)
        .catch((): { Package: string }[] => []);
      if (packages.some((item) => KERNEL.test(item.Package))) kernel = true;
    }
    if (rules.kernelApproval) {
      checks.push({
        name: 'Kernel novo aprovado por ti',
        ok: !kernel || approved,
        detail: kernel
          ? approved
            ? 'tem kernel novo (reinicia o nó): aprovado'
            : 'tem kernel novo: reiniciar o nó desliga todas as máquinas, precisa da tua aprovação'
          : 'sem kernel novo',
      });
    }
    if (rules.pveApproval) {
      const pve = update.hostPackages === null;
      checks.push({
        name: 'Versão nova do Proxmox VE aprovada por ti',
        ok: !pve || approved,
        detail: pve
          ? approved
            ? `Proxmox VE ${update.toVersion}: aprovado`
            : `Proxmox VE ${update.fromVersion} → ${update.toVersion}: precisa da tua aprovação`
          : 'só pacotes do sistema',
      });
    }
    return checks;
  }

  /** Uma validação falhou: volta para ele com o motivo (Waiting for reply). */
  /** Uma nota no registo e na tarefa, sem mudar o estado (ex.: à espera do backup). */
  async note(update: UpdateWithAccount, text: string) {
    await this.record.save(update, {}, text);
  }

  async failChecks(
    update: UpdateWithAccount,
    failed: UpdateCheck[],
    toFailed = false,
  ) {
    const reasons = failed.map((item) => `${item.name}: ${item.detail}`);
    if (toFailed) {
      await this.markFailed(
        update,
        `As validações do workflow não passaram: ${reasons.join('; ')}`,
      );
      return;
    }
    await this.updates.setStatus(
      update,
      'waiting',
      `As validações do workflow não passaram para ${updateLabel(update)} ${update.toVersion}:\n${reasons.map((reason) => `- ${reason}`).join('\n')}\nSe concordas em seguir, põe em Ready to update (ou responde "autorizo"); senão Mais tarde ou Cancelar.`,
    );
  }

  /** As validações passaram: o MyHomeLab instala-a já (e verifica), como sempre. */
  /**
   * "Ver e abrir as novas": as disponíveis que o filtro apanha passam para Espera por
   * estudo (ganham a tarefa e o registo). Uma por alvo: uma peça que já tem outra em
   * aberto espera que essa feche.
   */
  async openAvailable(
    userId: string,
    filter: UpdateFilter,
    reason: string,
  ): Promise<UpdateWithAccount[]> {
    const available = await this.prisma.appUpdate.findMany({
      where: {
        userId,
        status: AppUpdateStatus.NEW,
        boardTaskId: null,
        ...appsWhere(filter),
      },
      include: UPDATE_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
    if (!available.length) return [];
    const opened = await this.prisma.appUpdate.findMany({
      where: {
        userId,
        accountId: { in: [...new Set(available.map((u) => u.accountId!))] },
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
    const started: UpdateWithAccount[] = [];
    for (const update of available) {
      const target = updateTarget(update);
      if (busy.has(target)) continue;
      busy.add(target);
      await this.updates.start(plain(update), '', reason);
      started.push(await this.get(userId, update.id));
    }
    return started;
  }

  /**
   * "Se falhar: Failed": fica Failed com o motivo, sem pergunta. Ele recebe o aviso do fim
   * e a tarefa vai para a coluna Failed; para tentar outra vez, põe-na em Ready to update.
   */
  async markFailed(update: UpdateWithAccount, why: string) {
    const reason = why.trim().slice(0, 600) || 'sem motivo';
    await this.record.save(
      update,
      {
        status: AppUpdateStatus.FAILED,
        finishedAt: now(),
        result: reason,
        question: null,
        workflowCleared: false,
      },
      `❌ ${reason}`,
    );
  }

  async clearForInstall(update: UpdateWithAccount, failOnProblem = false) {
    if (update.status !== AppUpdateStatus.READY) {
      throw new Error(
        `A atualização está em ${STATUS_NAMES[update.status]}, não em Ready to update: não a instalo.`,
      );
    }
    return this.record.save(
      update,
      { workflowCleared: true, installStartedAt: null, failOnProblem },
      '✅ As validações do workflow passaram: instala-se agora (e verifica-se no fim).',
    );
  }
}
