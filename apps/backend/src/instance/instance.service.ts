import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  decideStandby,
  instanceActive,
  setInstanceStandby,
  standbySinceFromEnv,
} from './instanceMode';
import { SetInstanceModeDto } from './dto/set-instance-mode.dto';

const ROW_ID = 'default';

@Injectable()
export class InstanceService implements OnModuleInit {
  private readonly logger = new Logger(InstanceService.name);

  constructor(private readonly prisma: PrismaService) {}

  // Antes de qualquer agendador arrancar (o ScheduleModule só monta no bootstrap).
  async onModuleInit(): Promise<void> {
    const row = await this.prisma.instanceMode
      .findUnique({ where: { id: ROW_ID } })
      .catch(() => null);
    const standby = decideStandby(standbySinceFromEnv(), row);
    setInstanceStandby(standby);
    if (standby) {
      this.logger.warn(
        'Instância em espera: nada corre sozinho até um admin a ativar (Admin → Instância).',
      );
    }
  }

  status() {
    return {
      standby: !instanceActive(),
      restoredAt: standbySinceFromEnv()?.toISOString() ?? null,
    };
  }

  async setMode(userId: string, dto: SetInstanceModeDto) {
    if (!dto.standby && dto.confirm !== true) {
      throw new BadRequestException(
        'Para ativar esta instância confirma que o original já não está a correr.',
      );
    }
    await this.prisma.instanceMode.upsert({
      where: { id: ROW_ID },
      create: {
        id: ROW_ID,
        standby: dto.standby,
        changedAt: new Date(),
        changedBy: userId,
      },
      update: {
        standby: dto.standby,
        changedAt: new Date(),
        changedBy: userId,
      },
    });
    setInstanceStandby(dto.standby);
    this.logger.log(
      dto.standby ? 'Instância posta em espera.' : 'Instância ativada.',
    );
    return this.status();
  }
}
