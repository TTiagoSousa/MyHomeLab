import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { RUN_FREQUENCY_INTERVAL_MS } from '@myhomelab/shared';
import { RenphoConnection } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { decryptToken, encryptToken } from 'src/utils/crypto/token-cipher';
import { SCHEDULE_TIME_ZONE } from 'src/agent-schedule/helpers/nextRunAt';
import { localDay, offsetMinutes } from '../helpers/timeZone';
import {
  RenphoError,
  renphoLogin,
  renphoMeasurements,
  type RenphoDevice,
  type RenphoSession,
} from './renphoApi';
import { renphoWeighing } from './renphoWeighing';
import { ConnectRenphoDto, UpdateRenphoDto } from './dto/renpho.dto';

export const RENPHO_SOURCE = 'RENPHO';

// Um token com menos de um dia de vida já não se usa: entra-se outra vez.
const TOKEN_MARGIN_MS = 24 * 60 * 60 * 1000;

export interface RenphoSyncResult {
  created: number;
  total: number;
}

/** "+0100" para um instante no fuso da casa (a RENPHO só dá "WET"). */
const homeTimeZone = (at: Date) => {
  const minutes = offsetMinutes(SCHEDULE_TIME_ZONE, at.getTime());
  const sign = minutes < 0 ? '-' : '+';
  const abs = Math.abs(minutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  return `${sign}${hh}${mm}`;
};

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * A ligação à RENPHO (Saúde → Importar dados de saúde → RENPHO): guarda a conta,
 * traz as medições da balança como pesagens (uma medição = uma pesagem com todos
 * os valores) e liga cada uma ao aparelho de onde veio.
 */
@Injectable()
export class RenphoService {
  constructor(private readonly prisma: PrismaService) {}

  async connection(userId: string) {
    const connection = await this.prisma.renphoConnection.findUnique({
      where: { userId },
    });
    if (!connection) return { connected: false as const };
    const entries = await this.prisma.weightEntry.count({
      where: { userId, source: RENPHO_SOURCE },
    });
    return {
      connected: true as const,
      email: decryptToken(connection.email),
      accountName: connection.accountName,
      isActive: connection.isActive,
      runFrequency: connection.runFrequency,
      lastRunAt: connection.lastRunAt,
      lastSuccessAt: connection.lastSuccessAt,
      lastError: connection.lastError,
      lastCreated: connection.lastCreated,
      entries,
    };
  }

  /** Confirma a conta com um login, guarda-a e traz logo as medições todas. */
  async connect(userId: string, dto: ConnectRenphoDto) {
    const login = await renphoLogin(dto.email.trim(), dto.password).catch(
      (error: unknown) => {
        throw new BadRequestException({
          code: 'HEALTH_RENPHO_LOGIN',
          message: errorText(error),
        });
      },
    );
    const data = {
      email: encryptToken(dto.email.trim()),
      password: encryptToken(dto.password),
      token: encryptToken(login.token),
      tokenExpiresAt: login.expiresAt,
      renphoUserId: login.userId,
      accountName: login.accountName,
      lastError: null,
    };
    await this.prisma.renphoConnection.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
    await this.saveDevices(userId, login.devices);
    await this.sync(userId).catch(() => undefined);
    return this.connection(userId);
  }

  async update(userId: string, dto: UpdateRenphoDto) {
    await this.find(userId);
    await this.prisma.renphoConnection.update({
      where: { userId },
      data: {
        ...(dto.isActive != null ? { isActive: dto.isActive } : {}),
        ...(dto.runFrequency ? { runFrequency: dto.runFrequency } : {}),
      },
    });
    return this.connection(userId);
  }

  /** Desliga: esquece a conta. As pesagens ficam, salvo se se pedir para as apagar. */
  async disconnect(userId: string, removeEntries: boolean) {
    await this.find(userId);
    await this.prisma.renphoConnection.delete({ where: { userId } });
    if (removeEntries) {
      await this.prisma.weightEntry.deleteMany({
        where: { userId, source: RENPHO_SOURCE },
      });
    }
    return { connected: false as const };
  }

  async syncNow(userId: string) {
    try {
      return await this.sync(userId);
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      throw new BadRequestException({
        code: 'HEALTH_RENPHO_SYNC',
        message: errorText(error),
      });
    }
  }

  /** As ligações ativas cuja frequência já passou (para o scheduler). */
  async dueConnections() {
    const connections = await this.prisma.renphoConnection.findMany({
      where: { isActive: true },
      select: { userId: true, runFrequency: true, lastRunAt: true },
    });
    return connections.filter(
      (connection) =>
        !connection.lastRunAt ||
        Date.now() - connection.lastRunAt.getTime() >=
          RUN_FREQUENCY_INTERVAL_MS[connection.runFrequency],
    );
  }

  /**
   * Traz as medições mais recentes do que a última já importada (uma pesagem
   * apagada à mão não volta). Um erro fica guardado na ligação e volta a ser lançado.
   */
  async sync(userId: string): Promise<RenphoSyncResult> {
    const connection = await this.find(userId);
    await this.prisma.renphoConnection.update({
      where: { userId },
      data: { lastRunAt: new Date() },
    });
    try {
      const rows = await this.withSession(connection, renphoMeasurements);
      const newest = await this.prisma.weightEntry.findFirst({
        where: { userId, source: RENPHO_SOURCE },
        orderBy: { measuredAt: 'desc' },
        select: { measuredAt: true },
      });
      const since = newest?.measuredAt.getTime() ?? 0;
      const devices = await this.devicesByMac(
        userId,
        rows.map((row) => row.mac),
      );
      const fresh = rows
        .filter((row) => row.timeStamp * 1000 > since)
        .map((row) => {
          const measuredAt = new Date(row.timeStamp * 1000);
          const timeZone = homeTimeZone(measuredAt);
          return {
            userId,
            measuredAt,
            day: new Date(`${localDay(measuredAt, timeZone)}T00:00:00Z`),
            timeZone,
            deviceId: (row.mac && devices.get(row.mac)) || null,
            source: RENPHO_SOURCE,
            externalId: String(row.id),
            ...renphoWeighing(row),
          };
        })
        .filter((entry) => entry.weightKg != null);
      const { count } = await this.prisma.weightEntry.createMany({
        data: fresh,
        skipDuplicates: true,
      });
      await this.prisma.renphoConnection.update({
        where: { userId },
        data: {
          lastSuccessAt: new Date(),
          lastError: null,
          lastCreated: count,
        },
      });
      return { created: count, total: rows.length };
    } catch (error) {
      await this.prisma.renphoConnection.update({
        where: { userId },
        data: { lastError: errorText(error).slice(0, 500) },
      });
      throw error;
    }
  }

  private async find(userId: string) {
    const connection = await this.prisma.renphoConnection.findUnique({
      where: { userId },
    });
    if (!connection) throw new NotFoundException('A RENPHO não está ligada');
    return connection;
  }

  /**
   * Usa o token guardado; sem ele, perto do fim ou recusado, entra outra vez com o
   * email e a senha e guarda o novo token (e os aparelhos da conta).
   */
  private async withSession<T>(
    connection: RenphoConnection,
    action: (session: RenphoSession) => Promise<T>,
  ): Promise<T> {
    const stored =
      connection.token &&
      connection.renphoUserId &&
      (!connection.tokenExpiresAt ||
        connection.tokenExpiresAt.getTime() - Date.now() > TOKEN_MARGIN_MS)
        ? {
            token: decryptToken(connection.token),
            userId: connection.renphoUserId,
          }
        : null;
    if (stored) {
      try {
        return await action(stored);
      } catch (error) {
        if (!(error instanceof RenphoError && error.auth)) throw error;
      }
    }
    const login = await renphoLogin(
      decryptToken(connection.email),
      decryptToken(connection.password),
    );
    await this.prisma.renphoConnection.update({
      where: { userId: connection.userId },
      data: {
        token: encryptToken(login.token),
        tokenExpiresAt: login.expiresAt,
        renphoUserId: login.userId,
        accountName: login.accountName,
      },
    });
    await this.saveDevices(connection.userId, login.devices);
    return action(login);
  }

  /** As balanças da conta ficam em Peso → Aparelhos, marca RENPHO e o modelo. */
  private async saveDevices(userId: string, devices: RenphoDevice[]) {
    for (const device of devices) await this.deviceFor(userId, device);
  }

  private async devicesByMac(
    userId: string,
    macs: (string | null | undefined)[],
  ) {
    const map = new Map<string, string>();
    for (const mac of new Set(
      macs.filter((value): value is string => !!value),
    )) {
      map.set(
        mac,
        await this.deviceFor(userId, { mac, name: null, model: null }),
      );
    }
    return map;
  }

  private async deviceFor(userId: string, device: RenphoDevice) {
    const known = await this.prisma.measurementDevice.findFirst({
      where: { userId, externalId: device.mac },
      select: { id: true, model: true },
    });
    if (known) {
      if (device.model && !known.model) {
        await this.prisma.measurementDevice.update({
          where: { id: known.id },
          data: { model: device.model },
        });
      }
      return known.id;
    }
    const name = `RENPHO ${device.model ?? device.mac.slice(-5)}`;
    const sameName = await this.prisma.measurementDevice.findUnique({
      where: { userId_name: { userId, name } },
      select: { id: true },
    });
    if (sameName) {
      await this.prisma.measurementDevice.update({
        where: { id: sameName.id },
        data: { externalId: device.mac },
      });
      return sameName.id;
    }
    const hasDefault = await this.prisma.measurementDevice.count({
      where: { userId, kind: 'SCALE', isDefault: true },
    });
    const created = await this.prisma.measurementDevice.create({
      data: {
        userId,
        kind: 'SCALE',
        name,
        brand: 'RENPHO',
        model: device.model,
        externalId: device.mac,
        isDefault: !hasDefault,
      },
      select: { id: true },
    });
    return created.id;
  }
}
