import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  AppUpdateStatus,
  Prisma,
  WorkflowRunStatus,
} from 'src/generated/prisma/client/client';
import { createProxmoxClient } from 'src/proxmox/proxmox.client';
import { toProxmoxConnection } from 'src/server-connection/server-connection.service';
import { AppUpdateService } from './app-update.service';
import { UpdateRecordService } from './update-record.service';
import {
  STATUS_NAMES,
  STUDY_RETRIES,
  UPDATE_INCLUDE,
} from './app-update.constants';
import { UpdateWithAccount } from './app-update.types';
import { isHostUpdate, updateLabel } from './helpers/updateFields';
import { isMajorJump } from './helpers/updateChecks';
import { inWindow, nextWindowStart } from './helpers/installWindow';
import { now } from './helpers/updateDates';

/** Que atualizações um workflow trata: as do próprio Proxmox ou as das apps. */
export interface UpdateFilter {
  target: 'host' | 'apps';
  serverIds: string[];
  accountIds: string[];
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
      status: { in: TAKEN },
      boardTaskId: { not: null },
      ...(filter.target === 'host'
        ? {
            hostServerId: filter.serverIds.length
              ? { in: filter.serverIds }
              : { not: null },
          }
        : {
            component: null,
            accountId: filter.accountIds.length
              ? { in: filter.accountIds }
              : { not: null },
          }),
    };
    const candidates = await this.prisma.appUpdate.findMany({
      where,
      include: UPDATE_INCLUDE,
      orderBy: { createdAt: 'asc' },
    });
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
      .filter((id): id is string => Boolean(id) && id !== workflow.id);
    const otherWorkflows = new Set(
      (
        await this.prisma.workflow.findMany({
          where: { id: { in: otherIds }, enabled: true },
          select: { id: true },
        })
      ).map((item) => item.id),
    );
    const free = candidates.filter(
      (update) =>
        !(update.status === AppUpdateStatus.READY && update.workflowCleared) &&
        !(update.workflowRunId && openRuns.has(update.workflowRunId)) &&
        !(update.workflowId && otherWorkflows.has(update.workflowId)),
    );
    const picked =
      free.find((update) => update.workflowId === workflow.id) ?? free[0];
    if (!picked) return null;
    const first = picked.workflowId !== workflow.id;
    return this.record.save(
      picked,
      { workflowId: workflow.id, workflowRunId: runId },
      first
        ? `🧭 O workflow «${workflow.name}» trata desta atualização.`
        : undefined,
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
      case AppUpdateStatus.READY:
        return 'pronto';
      case AppUpdateStatus.WAITING:
        return 'precisaDeTi';
      case AppUpdateStatus.LATER:
        return 'maisTarde';
      default:
        return 'cancelada';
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
  async failChecks(update: UpdateWithAccount, failed: UpdateCheck[]) {
    const reasons = failed.map((item) => `${item.name}: ${item.detail}`);
    await this.updates.setStatus(
      update,
      'waiting',
      `As validações do workflow não passaram para ${updateLabel(update)} ${update.toVersion}:\n${reasons.map((reason) => `- ${reason}`).join('\n')}\nSe concordas em seguir, põe em Ready to update (ou responde "autorizo"); senão Mais tarde ou Cancelar.`,
    );
  }

  /** As validações passaram: o MyHomeLab instala-a já (e verifica), como sempre. */
  async clearForInstall(update: UpdateWithAccount) {
    if (update.status !== AppUpdateStatus.READY) {
      throw new Error(
        `A atualização está em ${STATUS_NAMES[update.status]}, não em Ready to update: não a instalo.`,
      );
    }
    return this.record.save(
      update,
      { workflowCleared: true, installStartedAt: null },
      '✅ As validações do workflow passaram: instala-se agora (e verifica-se no fim).',
    );
  }
}
