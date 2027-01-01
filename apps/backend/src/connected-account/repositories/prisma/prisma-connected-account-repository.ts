import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  AppMcp,
  ConnectedAccountRepository,
} from '../connected-account-repository';
import {
  ConnectedAccount,
  ConnectionProvider,
  DocKind,
  DocLinkType,
  NotificationKind,
} from 'src/generated/prisma/client/client';
import { encryptToken, decryptToken } from 'src/utils/crypto/token-cipher';

/**
 * Um segredo em claro, ou null se não se conseguir decifrar (chave trocada, valor
 * estragado): um campo ilegível não pode deitar abaixo a conta inteira — o resto dela
 * continua a servir e o campo em falta pede para voltar a ligar.
 */
function decryptField(
  account: ConnectedAccount,
  field: string,
  value: string | null,
): string | null {
  if (!value) return null;
  try {
    return decryptToken(value);
  } catch (error) {
    new Logger('ConnectedAccount').warn(
      `Conta ${account.id}: o campo ${field} não se decifra (${error instanceof Error ? error.message : String(error)}) — fica vazio.`,
    );
    return null;
  }
}

/** A conta com os segredos em claro (na base de dados estão cifrados). */
export function decryptAccount(account: ConnectedAccount): ConnectedAccount {
  return {
    ...account,
    accessToken: decryptField(account, 'accessToken', account.accessToken),
    refreshToken: decryptField(account, 'refreshToken', account.refreshToken),
    caldavPassword: decryptField(
      account,
      'caldavPassword',
      account.caldavPassword,
    ),
    appPassword: decryptField(account, 'appPassword', account.appPassword),
    apiClientSecret: decryptField(
      account,
      'apiClientSecret',
      account.apiClientSecret,
    ),
  };
}

@Injectable()
export class PrismaConnectedAccountRepository implements ConnectedAccountRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<ConnectedAccount | null> {
    const account = await this.prisma.connectedAccount.findUnique({
      where: { id },
    });
    return account ? decryptAccount(account) : null;
  }

  async findByUserAndEmail(
    userId: string,
    emailAddress: string,
    provider: ConnectionProvider,
  ): Promise<ConnectedAccount | null> {
    // O mesmo email pode estar ligado no Gmail e no Google Tasks (duas contas).
    const account = await this.prisma.connectedAccount.findFirst({
      where: { userId, emailAddress, provider },
    });
    return account ? decryptAccount(account) : null;
  }

  async findByUserAndCaldav(
    userId: string,
    caldavUrl: string,
    caldavUsername: string,
  ): Promise<ConnectedAccount | null> {
    const account = await this.prisma.connectedAccount.findFirst({
      where: { userId, caldavUrl, caldavUsername },
    });
    return account ? decryptAccount(account) : null;
  }

  async findAllByUser(
    userId: string,
    provider?: ConnectionProvider,
  ): Promise<ConnectedAccount[]> {
    const accounts = await this.prisma.connectedAccount.findMany({
      where: {
        userId,
        disconnectedAt: null,
        ...(provider ? { provider } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
    return accounts.map(decryptAccount);
  }

  /**
   * Quando um Coolify muda de sítio, as apps personalizadas que correm nele e estavam no
   * mesmo servidor e CT/VM vão com ele (as que foram postas noutro sítio à mão ficam).
   */
  async moveHostedCustomApps(
    hostAccountId: string,
    from: { serverConnectionId: string | null; guestVmid: number | null },
    to: { serverConnectionId: string | null; guestVmid: number | null },
  ) {
    await this.prisma.connectedAccount.updateMany({
      where: {
        hostAccountId,
        provider: ConnectionProvider.CUSTOM_APP,
        serverConnectionId: from.serverConnectionId,
        guestVmid: from.guestVmid,
      },
      data: to,
    });
  }

  /** As contas ativas de uma pessoa — é o que o assistente pode ver. */
  async findAllActiveByUser(userId: string): Promise<ConnectedAccount[]> {
    const accounts = await this.prisma.connectedAccount.findMany({
      where: { userId, isActive: true, disconnectedAt: null },
      orderBy: { createdAt: 'asc' },
    });
    return accounts.map(decryptAccount);
  }

  async findAllByProviders(
    providers: ConnectionProvider[],
  ): Promise<ConnectedAccount[]> {
    const accounts = await this.prisma.connectedAccount.findMany({
      where: { provider: { in: providers }, disconnectedAt: null },
    });
    return accounts.map(decryptAccount);
  }

  async findAllActiveAcrossUsers(): Promise<ConnectedAccount[]> {
    const accounts = await this.prisma.connectedAccount.findMany({
      where: { isActive: true, disconnectedAt: null },
    });
    return accounts.map(decryptAccount);
  }

  async create(data: {
    userId: string;
    provider: ConnectionProvider;
    emailAddress?: string;
    displayName?: string;
    accessToken?: string;
    refreshToken?: string;
    tokenExpiresAt?: Date;
    scopes?: string[];
    caldavUrl?: string;
    caldavUsername?: string;
    caldavPassword?: string;
    baseUrl?: string;
    username?: string;
    appPassword?: string;
    isAdmin?: boolean;
    accountWide?: boolean;
    allowDelete?: boolean;
    apiClientId?: string;
    apiClientSecret?: string;
    tlsFingerprint?: string;
  }): Promise<ConnectedAccount> {
    const encrypted = {
      ...data,
      accessToken: data.accessToken ? encryptToken(data.accessToken) : null,
      refreshToken: data.refreshToken ? encryptToken(data.refreshToken) : null,
      caldavPassword: data.caldavPassword
        ? encryptToken(data.caldavPassword)
        : null,
      appPassword: data.appPassword ? encryptToken(data.appPassword) : null,
      apiClientSecret: data.apiClientSecret
        ? encryptToken(data.apiClientSecret)
        : null,
    };
    // Religar a mesma app (mesmo endereço e utilizador) revive a linha desligada: as
    // permissões dos agentes, os workflows, os backups, os atalhos e as ligações ao Drive
    // estão presos ao id e continuam a valer. Antes nascia outra conta e perdia-se tudo.
    const previous = await this.findDisconnectedTwin(data);
    if (previous) {
      const revived = await this.prisma.connectedAccount.update({
        where: { id: previous.id },
        data: { ...encrypted, disconnectedAt: null, isActive: true },
      });
      return decryptAccount(revived);
    }
    const account = await this.prisma.connectedAccount.create({
      data: {
        ...data,
        accessToken: data.accessToken ? encryptToken(data.accessToken) : null,
        refreshToken: data.refreshToken
          ? encryptToken(data.refreshToken)
          : null,
        caldavPassword: data.caldavPassword
          ? encryptToken(data.caldavPassword)
          : null,
        appPassword: data.appPassword ? encryptToken(data.appPassword) : null,
        apiClientSecret: data.apiClientSecret
          ? encryptToken(data.apiClientSecret)
          : null,
      },
    });
    return decryptAccount(account);
  }

  /**
   * A conta desligada mais recente com a mesma identidade (app, endereço, CalDAV,
   * utilizador e email). Sem nada que a identifique (nem endereço nem email), nenhuma.
   */
  private async findDisconnectedTwin(data: {
    userId: string;
    provider: ConnectionProvider;
    baseUrl?: string;
    caldavUrl?: string;
    username?: string;
    emailAddress?: string;
  }) {
    if (!data.baseUrl && !data.caldavUrl && !data.emailAddress) return null;
    return this.prisma.connectedAccount.findFirst({
      where: {
        userId: data.userId,
        provider: data.provider,
        disconnectedAt: { not: null },
        baseUrl: data.baseUrl ?? null,
        caldavUrl: data.caldavUrl ?? null,
        username: data.username ?? null,
        emailAddress: data.emailAddress ?? null,
      },
      orderBy: { disconnectedAt: 'desc' },
      select: { id: true },
    });
  }

  /** As versões novas de uma conta (Apps ligadas → Atualizações), as mais recentes primeiro. */
  async findUpdates(accountId: string) {
    return this.prisma.appUpdate.findMany({
      where: { accountId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        fromVersion: true,
        toVersion: true,
        releaseUrl: true,
        component: true,
        componentTitle: true,
        componentGroup: true,
        status: true,
        risk: true,
        summary: true,
        boardTaskKey: true,
        updateAfter: true,
        recheckAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  /** O servidor é deste utilizador (para ligar uma app a ele). */
  async ownsServer(userId: string, serverId: string): Promise<boolean> {
    const server = await this.prisma.serverConnection.findFirst({
      where: { id: serverId, userId },
      select: { id: true },
    });
    return Boolean(server);
  }

  /** Uma divisão (para ver de que casa é). */
  findRoom(id: string) {
    return this.prisma.houseRoom.findUnique({
      where: { id },
      select: { houseId: true },
    });
  }

  /** A casa é deste utilizador (para pôr um router nela). */
  async ownsHouse(userId: string, houseId: string): Promise<boolean> {
    const house = await this.prisma.house.findFirst({
      where: { id: houseId, userId },
      select: { id: true },
    });
    return Boolean(house);
  }

  /**
   * Ao voltar a ligar a mesma app (mesmo endereço e utilizador), os documentos que
   * estavam ligados à conta desligada passam para a nova. Devolve quantos passaram.
   */
  async inheritDocLinks(account: ConnectedAccount, label: string) {
    const old = await this.prisma.connectedAccount.findMany({
      where: {
        userId: account.userId,
        provider: account.provider,
        id: { not: account.id },
        disconnectedAt: { not: null },
        baseUrl: account.baseUrl,
        caldavUrl: account.caldavUrl,
        username: account.username,
      },
      select: { id: true },
    });
    if (!old.length) return 0;
    const links = await this.prisma.docLink.findMany({
      where: {
        type: DocLinkType.APP,
        targetId: { in: old.map((item) => item.id) },
        // Os registos (das atualizações da conta antiga) ficam com ela.
        doc: { kind: { not: DocKind.LOG } },
      },
    });
    let moved = 0;
    for (const link of links) {
      const existing = await this.prisma.docLink.findUnique({
        where: {
          docId_type_targetId: {
            docId: link.docId,
            type: DocLinkType.APP,
            targetId: account.id,
          },
        },
      });
      if (existing) {
        await this.prisma.docLink.delete({ where: { id: link.id } });
        continue;
      }
      await this.prisma.docLink.update({
        where: { id: link.id },
        data: { targetId: account.id, label },
      });
      moved += 1;
    }
    return moved;
  }

  async update(
    id: string,
    data: Partial<{
      displayName: string;
      accessToken: string;
      refreshToken: string;
      tokenExpiresAt: Date | null;
      scopes: string[];
      isActive: boolean;
      lastProposalRunAt: Date;
      lastRunAt: Date;
      caldavUrl: string;
      caldavUsername: string;
      caldavPassword: string;
      baseUrl: string;
      disconnectedAt: Date | null;
      isAdmin: boolean;
      accountWide: boolean;
      allowDelete: boolean;
      appVersion: string | null;
      appLatestVersion: string | null;
      appLatestUrl: string | null;
      appCheckedAt: Date;
      serverConnectionId: string | null;
      guestVmid: number | null;
      houseId: string | null;
      roomId: string | null;
      hostAccountId: string | null;
      hostResourceUuid: string | null;
      hostResourceName: string | null;
      apiClientId: string | null;
      apiClientSecret: string | null;
      username: string;
      appPassword: string;
      tlsFingerprint: string | null;
    }>,
  ): Promise<ConnectedAccount> {
    const account = await this.prisma.connectedAccount.update({
      where: { id },
      data: {
        ...data,
        accessToken:
          data.accessToken !== undefined
            ? encryptToken(data.accessToken)
            : undefined,
        refreshToken:
          data.refreshToken !== undefined
            ? encryptToken(data.refreshToken)
            : undefined,
        caldavPassword:
          data.caldavPassword !== undefined
            ? encryptToken(data.caldavPassword)
            : undefined,
        appPassword:
          data.appPassword !== undefined
            ? encryptToken(data.appPassword)
            : undefined,
        apiClientSecret:
          data.apiClientSecret === undefined
            ? undefined
            : data.apiClientSecret && encryptToken(data.apiClientSecret),
      },
    });
    return decryptAccount(account);
  }

  // Desligar não apaga a linha: as regras de email e os pares de sincronização vivem
  // penduradas nela e voltam a valer se o mesmo email for religado. As credenciais são
  // limpas — quem religa passa outra vez pelo OAuth e recebe tokens novos.
  async disconnect(id: string): Promise<void> {
    await this.prisma.connectedAccount.update({
      where: { id },
      data: {
        disconnectedAt: new Date(),
        accessToken: null,
        refreshToken: null,
        tokenExpiresAt: null,
        caldavPassword: null,
        appPassword: null,
        apiClientSecret: null,
        scopes: [],
        isActive: false,
      },
    });
  }

  /**
   * O Google retirou o acesso (invalid_grant): a conta sai do trabalho automático
   * (isActive false — a lista mostra "Volta a ligar") e abre-se um aviso, um só por conta.
   * Antes continuava "ligada", as regras davam 500 e a página dizia "correu há 5 min".
   */
  async markNeedsReconnect(
    account: ConnectedAccount,
    message: string,
  ): Promise<void> {
    await this.prisma.connectedAccount.update({
      where: { id: account.id },
      data: { isActive: false, accessToken: null, tokenExpiresAt: null },
    });
    const subject = reconnectSubject(account.id);
    const open = await this.prisma.notification.findFirst({
      where: { userId: account.userId, subject, resolvedAt: null },
    });
    if (open) return;
    const app =
      account.provider === ConnectionProvider.GOOGLE_TASKS
        ? 'Google Tasks'
        : account.provider === ConnectionProvider.GOOGLE_DRIVE
          ? 'Google Drive'
          : account.provider === ConnectionProvider.GOOGLE_CALENDAR
            ? 'Google Calendar'
            : 'Gmail';
    await this.prisma.notification.create({
      data: {
        userId: account.userId,
        subject,
        connectedAccountId: account.id,
        kind: NotificationKind.APP_PROBLEM,
        title: `${app}${account.emailAddress ? ` (${account.emailAddress})` : ''}: volta a ligar a conta`,
        message,
      },
    });
  }

  async findMcp(accountId: string): Promise<AppMcp | null> {
    const row = await this.prisma.appMcpConnection.findUnique({
      where: { accountId },
    });
    return row
      ? { ...row, refreshToken: decryptToken(row.refreshToken) }
      : null;
  }

  async saveMcp(
    accountId: string,
    refreshToken: string,
    scopes: string[],
  ): Promise<void> {
    const data = {
      refreshToken: encryptToken(refreshToken),
      scopes,
      toolCount: null,
      checkedAt: null,
      lastError: null,
      failedServers: [],
    };
    await this.prisma.appMcpConnection.upsert({
      where: { accountId },
      create: { accountId, ...data },
      update: data,
    });
  }

  async markMcpChecked(
    accountId: string,
    check: {
      toolCount: number | null;
      lastError: string | null;
      failedServers: string[];
    },
  ): Promise<void> {
    await this.prisma.appMcpConnection.updateMany({
      where: { accountId },
      data: {
        checkedAt: new Date(),
        lastError: check.lastError,
        failedServers: check.failedServers,
        ...(check.toolCount === null ? {} : { toolCount: check.toolCount }),
      },
    });
  }

  /**
   * As outras contas Google ainda ligadas com este email (de qualquer utilizador): usam o
   * mesmo cliente OAuth, e revogar um token na Google tira a autorização a todas.
   */
  async otherLiveGoogleAccounts(
    id: string,
    emailAddress: string,
  ): Promise<{ id: string; hasMcp: boolean }[]> {
    const rows = await this.prisma.connectedAccount.findMany({
      where: {
        id: { not: id },
        disconnectedAt: null,
        provider: {
          in: [
            ConnectionProvider.GMAIL,
            ConnectionProvider.GOOGLE_TASKS,
            ConnectionProvider.GOOGLE_DRIVE,
            ConnectionProvider.GOOGLE_CALENDAR,
          ],
        },
        emailAddress: { equals: emailAddress, mode: 'insensitive' },
      },
      select: { id: true, mcp: { select: { id: true } } },
    });
    return rows.map((row) => ({ id: row.id, hasMcp: Boolean(row.mcp) }));
  }

  async deleteMcp(accountId: string): Promise<void> {
    await this.prisma.appMcpConnection.deleteMany({ where: { accountId } });
  }

  /** Religou-se a conta: fecha o aviso "volta a ligar". */
  async resolveNeedsReconnect(account: ConnectedAccount): Promise<void> {
    await this.prisma.notification.updateMany({
      where: {
        userId: account.userId,
        subject: reconnectSubject(account.id),
        resolvedAt: null,
      },
      data: { resolvedAt: new Date() },
    });
  }
}

const reconnectSubject = (accountId: string) => `reconnect:${accountId}`;
