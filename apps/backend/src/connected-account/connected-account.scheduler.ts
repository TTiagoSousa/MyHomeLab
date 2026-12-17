import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { ConnectedAccountService } from './connected-account.service';
import { instanceActive } from 'src/instance/instanceMode';

/**
 * De 6 em 6 horas (e um minuto depois de arrancar) vê se as apps ligadas que
 * dizem a versão já têm uma nova. Uma volta não arranca enquanto a anterior
 * não acabar.
 */
@Injectable()
export class ConnectedAccountScheduler implements OnApplicationBootstrap {
  private readonly logger = new Logger(ConnectedAccountScheduler.name);
  private checking = false;
  private reconnecting = false;

  constructor(private readonly accounts: ConnectedAccountService) {}

  onApplicationBootstrap() {
    setTimeout(() => void this.checkVersions(), 60_000);
  }

  /** Os routers TP-Link desligados voltam a ligar sozinhos (cada um de 5 em 5 minutos). */
  @Interval(60_000)
  async reconnectRouters(): Promise<void> {
    if (!instanceActive()) return;
    // Um router lento a responder não deixa a volta seguinte começar por cima.
    if (this.reconnecting) return;
    this.reconnecting = true;
    try {
      await this.accounts.reconnectTplinkRouters();
    } catch (error) {
      this.logger.warn(
        `Falha a voltar a ligar os routers: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.reconnecting = false;
    }
  }

  @Interval(6 * 60 * 60_000)
  async checkVersions(): Promise<void> {
    if (!instanceActive()) return;
    if (this.checking) return;
    this.checking = true;
    try {
      await this.accounts.checkAllVersions();
    } catch (error) {
      this.logger.error(
        'Falha a verificar as versões das apps ligadas',
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      this.checking = false;
    }
  }
}
