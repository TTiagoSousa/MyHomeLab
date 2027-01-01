import {
  ConnectedAccount,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';

export interface ConnectedAccountRepository {
  findById(id: string): Promise<ConnectedAccount | null>;
  findByUserAndEmail(
    userId: string,
    emailAddress: string,
    provider: ConnectionProvider,
  ): Promise<ConnectedAccount | null>;
  findByUserAndCaldav(
    userId: string,
    caldavUrl: string,
    caldavUsername: string,
  ): Promise<ConnectedAccount | null>;
  findAllByUser(
    userId: string,
    provider?: ConnectionProvider,
  ): Promise<ConnectedAccount[]>;
  findAllActiveAcrossUsers(): Promise<ConnectedAccount[]>;
  create(data: {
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
    isAdmin?: boolean;
    accountWide?: boolean;
    allowDelete?: boolean;
  }): Promise<ConnectedAccount>;
  update(
    id: string,
    data: Partial<{
      displayName: string;
      accessToken: string;
      refreshToken: string;
      tokenExpiresAt: Date;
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
    }>,
  ): Promise<ConnectedAccount>;
  disconnect(id: string): Promise<void>;
  markNeedsReconnect(account: ConnectedAccount, message: string): Promise<void>;
  resolveNeedsReconnect(account: ConnectedAccount): Promise<void>;
  /** O MCP oficial da conta, com o refresh token em claro (null = não ligado). */
  findMcp(accountId: string): Promise<AppMcp | null>;
  saveMcp(
    accountId: string,
    refreshToken: string,
    scopes: string[],
  ): Promise<void>;
  markMcpChecked(
    accountId: string,
    check: {
      toolCount: number | null;
      lastError: string | null;
      failedServers: string[];
    },
  ): Promise<void>;
  deleteMcp(accountId: string): Promise<void>;
}

export interface AppMcp {
  accountId: string;
  refreshToken: string;
  scopes: string[];
  toolCount: number | null;
  checkedAt: Date | null;
  lastError: string | null;
  /** Os MCP da app que falharam na última verificação (ex.: ["sheets"]). */
  failedServers: string[];
  createdAt: Date;
}
