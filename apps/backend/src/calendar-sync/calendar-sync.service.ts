import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  CalendarSyncGroup,
  CalendarSyncLink,
  ConnectedAccount,
  ConnectionProvider,
  TodoSyncScope,
} from 'src/generated/prisma/client/client';
import {
  decryptAccount,
  PrismaConnectedAccountRepository,
} from 'src/connected-account/repositories/prisma/prisma-connected-account-repository';
import { ensureFreshAccessToken } from 'src/connected-account/helpers/ensureFreshAccessToken';
import { GOOGLE_CALENDAR_SCOPE } from 'src/connected-account/google/google-oauth.client';
import { hostOf } from 'src/nextcloud/nextcloud.client';
import { listPath } from 'src/todo/helpers/listPath';
import { SYNC_INTERVALS } from 'src/todo-sync/todo-sync.service';
import { googleCalendarRemote } from './google/googleCalendar.client';
import { nextcloudCalendarRemote } from './nextcloud/nextcloudCalendar.client';
import { CalendarNotFoundError, EventRemote } from './remote/eventRemote';
import {
  CalendarGroupAccount,
  reconcileCalendarGroup,
} from './helpers/reconcileCalendarGroup';
import { syncCalendarLink } from './helpers/syncCalendarLink';
import { SaveCalendarSyncGroupDto } from './dto/calendar-sync.dto';

const errorText = (error: unknown) => {
  if (error instanceof CalendarNotFoundError)
    return 'O calendário foi apagado lá: volta a ser criado na próxima volta.';
  return error instanceof Error ? error.message : String(error);
};

/** As contas que entram nos grupos: as do Google Calendar e as Nextcloud. */
const SYNC_PROVIDERS: ConnectionProvider[] = [
  ConnectionProvider.GOOGLE_CALENDAR,
  ConnectionProvider.NEXTCLOUD,
];

const accountLabel = (
  account: Pick<
    ConnectedAccount,
    | 'provider'
    | 'emailAddress'
    | 'displayName'
    | 'caldavUsername'
    | 'baseUrl'
    | 'caldavUrl'
  >,
) => {
  if (account.provider !== ConnectionProvider.NEXTCLOUD)
    return account.emailAddress ?? account.displayName ?? 'Google';
  const host = hostOf(account.baseUrl ?? account.caldavUrl);
  return (
    account.displayName ??
    ([account.caldavUsername, host].filter(Boolean).join('@') || 'Nextcloud')
  );
};

/** Uma conta Google Calendar a quem a Google não deu o acesso ao calendário: falta voltar a ligá-la. */
const missesCalendar = (
  account: Pick<ConnectedAccount, 'provider' | 'scopes'>,
) =>
  account.provider === ConnectionProvider.GOOGLE_CALENDAR &&
  !account.scopes.includes(GOOGLE_CALENDAR_SCOPE);

/**
 * A sincronização do Calendário com o Google Calendar e o Nextcloud, por grupos (como a das
 * Tarefas): umas contas e o que sincroniza (tudo, ou só uns calendários). Cada calendário,
 * pelo nome, fica igual em todos os sítios do grupo, criado onde faltar.
 */
@Injectable()
export class CalendarSyncService {
  private readonly logger = new Logger(CalendarSyncService.name);
  private readonly running = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: PrismaConnectedAccountRepository,
  ) {}

  async overview(userId: string) {
    const [setting, calendars, groups, accounts] = await Promise.all([
      this.prisma.calendarSyncSetting.findUnique({ where: { userId } }),
      this.prisma.calendar.findMany({
        where: { userId },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, name: true, color: true, parentId: true },
      }),
      this.prisma.calendarSyncGroup.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
        include: {
          links: {
            where: { account: { disconnectedAt: null } },
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              calendarId: true,
              accountId: true,
              remoteListName: true,
              lastSyncAt: true,
              lastError: true,
              _count: { select: { items: true } },
            },
          },
        },
      }),
      this.prisma.connectedAccount.findMany({
        where: {
          userId,
          provider: { in: SYNC_PROVIDERS },
          disconnectedAt: null,
        },
        orderBy: { createdAt: 'asc' },
        select: {
          id: true,
          provider: true,
          emailAddress: true,
          displayName: true,
          caldavUsername: true,
          baseUrl: true,
          caldavUrl: true,
          isActive: true,
          scopes: true,
        },
      }),
    ]);
    return {
      enabled: setting?.enabled ?? false,
      intervalMinutes: setting?.intervalMinutes ?? 15,
      lastRunAt: setting?.lastRunAt ?? null,
      running: this.running.has(userId),
      calendars: calendars.map(({ parentId, ...calendar }) => ({
        ...calendar,
        name: listPath({ ...calendar, parentId }, calendars),
      })),
      accounts: accounts.map((account) => ({
        id: account.id,
        provider: account.provider,
        emailAddress: account.emailAddress,
        label: accountLabel(account),
        isActive: account.isActive,
        needsReconnect: missesCalendar(account),
      })),
      groups: groups.map(({ links, ...group }) => ({
        ...group,
        links: links.map(({ _count, ...link }) => ({
          ...link,
          events: _count.items,
        })),
      })),
    };
  }

  async saveSetting(
    userId: string,
    input: { enabled?: boolean; intervalMinutes?: number },
  ) {
    if (
      input.intervalMinutes !== undefined &&
      !SYNC_INTERVALS.includes(input.intervalMinutes)
    )
      throw new BadRequestException('Escolhe um dos intervalos da lista.');
    const before = await this.prisma.calendarSyncSetting.findUnique({
      where: { userId },
    });
    await this.prisma.calendarSyncSetting.upsert({
      where: { userId },
      create: { userId, ...input },
      update: input,
    });
    if (input.enabled && !before?.enabled) this.runInBackground(userId);
    return this.overview(userId);
  }

  /** Os calendários de uma conta (para escolher em "Só estes calendários"). */
  async remoteLists(userId: string, accountId: string) {
    const account = await this.ownAccount(userId, accountId);
    return (await this.remoteFor(account)).listCalendars();
  }

  async saveGroup(
    userId: string,
    input: SaveCalendarSyncGroupDto,
    id?: string,
  ) {
    const accountIds = [...new Set(input.accountIds)];
    for (const accountId of accountIds)
      await this.ownAccount(userId, accountId);
    const listNames = [
      ...new Set(input.listNames.map((name) => name.trim()).filter(Boolean)),
    ];
    if (input.scope === TodoSyncScope.LISTS && !listNames.length)
      throw new BadRequestException(
        'Escolhe pelo menos um calendário, ou "Tudo".',
      );
    if (id) {
      const exists = await this.prisma.calendarSyncGroup.findFirst({
        where: { id, userId },
      });
      if (!exists) throw new NotFoundException('Este grupo já não existe.');
    }
    const data = {
      name: input.name.trim(),
      scope: input.scope,
      listNames: input.scope === TodoSyncScope.LISTS ? listNames : [],
      accountIds,
    };
    if (this.running.has(userId))
      throw new ConflictException(
        'A sincronização está a correr: tenta outra vez daqui a pouco.',
      );
    this.running.add(userId);
    try {
      const group = id
        ? await this.prisma.calendarSyncGroup.update({ where: { id }, data })
        : await this.prisma.calendarSyncGroup.create({
            data: { userId, ...data },
          });
      await this.linkGroup(group);
    } finally {
      this.running.delete(userId);
    }
    const setting = await this.prisma.calendarSyncSetting.findUnique({
      where: { userId },
    });
    if (setting?.enabled) this.runInBackground(userId);
    return this.overview(userId);
  }

  private runInBackground(userId: string) {
    void this.runUser(userId).catch((error: unknown) =>
      this.logger.warn(`Sincronização do calendário: ${errorText(error)}`),
    );
  }

  /** Desfaz o grupo: os eventos ficam como estão cá e nas contas. */
  async removeGroup(userId: string, id: string) {
    const removed = await this.prisma.calendarSyncGroup.deleteMany({
      where: { id, userId },
    });
    if (!removed.count)
      throw new NotFoundException('Este grupo já não existe.');
    return this.overview(userId);
  }

  /**
   * Antes de apagar um calendário daqui: apaga-o também nas contas onde está ligado e
   * tira-o do "Só estes calendários". Sem isto, a volta seguinte voltava a criá-lo cá.
   */
  async forgetCalendar(userId: string, calendarId: string) {
    const links = await this.prisma.calendarSyncLink.findMany({
      where: { userId, calendarId },
      include: { group: true, account: true },
    });
    if (!links.length) return;
    if (this.running.has(userId))
      throw new ConflictException(
        'A sincronização está a correr: tenta apagar daqui a pouco.',
      );
    this.running.add(userId);
    try {
      const failures: string[] = [];
      for (const link of links) {
        try {
          if (!link.account.isActive || link.account.disconnectedAt)
            throw new Error('a conta está desligada');
          await (
            await this.remoteFor(link.account)
          ).deleteCalendar(link.remoteListId);
        } catch (error) {
          failures.push(`${accountLabel(link.account)}: ${errorText(error)}`);
        }
      }
      if (failures.length)
        throw new ConflictException(
          `Não deu para apagar o calendário nas contas ligadas (${failures.join(' · ')}). Tira-o da sincronização ou tenta outra vez.`,
        );
      const key = (name: string) => name.trim().toLowerCase();
      for (const { group, remoteListName } of links) {
        if (group.scope !== TodoSyncScope.LISTS) continue;
        const listNames = group.listNames.filter(
          (name) => key(name) !== key(remoteListName),
        );
        if (listNames.length === group.listNames.length) continue;
        await this.prisma.calendarSyncGroup.update({
          where: { id: group.id },
          data: { listNames },
        });
        group.listNames = listNames;
      }
      await this.prisma.calendarSyncLink.deleteMany({
        where: { userId, calendarId },
      });
    } finally {
      this.running.delete(userId);
    }
  }

  async runNow(userId: string) {
    await this.runUser(userId);
    return this.overview(userId);
  }

  async runUser(userId: string) {
    if (this.running.has(userId)) return;
    this.running.add(userId);
    try {
      const groups = await this.prisma.calendarSyncGroup.findMany({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      });
      for (const group of groups) {
        await this.linkGroup(group);
        const links = await this.prisma.calendarSyncLink.findMany({
          where: {
            groupId: group.id,
            account: { isActive: true, disconnectedAt: null },
          },
          orderBy: { createdAt: 'asc' },
        });
        await this.runLinks(links);
      }
    } finally {
      await this.prisma.calendarSyncSetting
        .updateMany({ where: { userId }, data: { lastRunAt: new Date() } })
        .catch(() => undefined);
      this.running.delete(userId);
    }
  }

  async runDue() {
    const settings = await this.prisma.calendarSyncSetting.findMany({
      where: { enabled: true },
      select: { userId: true, intervalMinutes: true, lastRunAt: true },
    });
    const now = Date.now();
    for (const setting of settings) {
      const due =
        !setting.lastRunAt ||
        now - setting.lastRunAt.getTime() >=
          setting.intervalMinutes * 60_000 - 30_000;
      if (!due) continue;
      await this.runUser(setting.userId).catch((error: unknown) =>
        this.logger.warn(`Sincronização do calendário: ${errorText(error)}`),
      );
    }
  }

  private async linkGroup(group: CalendarSyncGroup) {
    const reachable: CalendarGroupAccount[] = [];
    const unreachable: string[] = [];
    const problems: string[] = [];
    const gone: string[] = [];
    for (const accountId of group.accountIds) {
      const account = await this.prisma.connectedAccount.findFirst({
        where: {
          id: accountId,
          userId: group.userId,
          provider: { in: SYNC_PROVIDERS },
        },
      });
      if (!account) {
        gone.push(accountId);
        continue;
      }
      if (!account.isActive || account.disconnectedAt) {
        unreachable.push(accountId);
        continue;
      }
      try {
        const remote = await this.remoteFor(account);
        reachable.push({
          id: account.id,
          label: accountLabel(account),
          remote,
          calendars: await remote.listCalendars(),
        });
      } catch (error) {
        unreachable.push(accountId);
        problems.push(`${accountLabel(account)}: ${errorText(error)}`);
      }
    }
    try {
      problems.push(
        ...(await reconcileCalendarGroup(
          this.prisma,
          group,
          reachable,
          unreachable,
        )),
      );
    } catch (error) {
      problems.push(errorText(error));
    }
    await this.prisma.calendarSyncGroup.update({
      where: { id: group.id },
      data: {
        ...(gone.length
          ? { accountIds: group.accountIds.filter((id) => !gone.includes(id)) }
          : {}),
        lastError: problems.length ? problems.join(' · ').slice(0, 1000) : null,
      },
    });
  }

  private async runLinks(links: CalendarSyncLink[]) {
    const remotes = new Map<string, EventRemote>();
    for (const link of links) {
      try {
        let remote = remotes.get(link.accountId);
        if (!remote) {
          const account = await this.prisma.connectedAccount.findUniqueOrThrow({
            where: { id: link.accountId },
          });
          remote = await this.remoteFor(account);
          remotes.set(link.accountId, remote);
        }
        await syncCalendarLink(this.prisma, link, remote);
        await this.prisma.calendarSyncLink.update({
          where: { id: link.id },
          data: { lastSyncAt: new Date(), lastError: null },
        });
      } catch (error) {
        await this.prisma.calendarSyncLink
          .update({
            where: { id: link.id },
            data: { lastError: errorText(error).slice(0, 500) },
          })
          .catch(() => undefined);
      }
    }
  }

  private async ownAccount(userId: string, accountId: string) {
    const account = await this.prisma.connectedAccount.findFirst({
      where: {
        id: accountId,
        userId,
        provider: { in: SYNC_PROVIDERS },
        disconnectedAt: null,
      },
    });
    if (!account) throw new NotFoundException('Esta conta já não existe.');
    return account;
  }

  /** Os eventos de uma conta: o Google com um token válido, o Nextcloud por CalDAV. */
  private async remoteFor(account: ConnectedAccount): Promise<EventRemote> {
    if (account.provider === ConnectionProvider.NEXTCLOUD)
      return nextcloudCalendarRemote(decryptAccount(account));
    if (missesCalendar(account))
      throw new Error(
        'esta conta Google não deu acesso ao calendário — volta a ligá-la em Apps (Google Calendar)',
      );
    return googleCalendarRemote(
      await ensureFreshAccessToken(account.id, this.accounts),
    );
  }
}
