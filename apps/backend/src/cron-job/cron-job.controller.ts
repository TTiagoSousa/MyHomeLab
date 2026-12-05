import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { CronJobService } from './cron-job.service';
import { SaveCronJobDto, SetCronJobEnabledDto } from './dto/save-cron-job.dto';

type AuthedRequest = Request & { user: JwtPayload };

/** Os cron jobs de uma app ligada: as tarefas fixas que o MyHomeLab corre sozinho. */
@Controller('connected-account/:accountId/cron-jobs')
@UseGuards(JwtAuthGuard)
export class CronJobController {
  constructor(private readonly service: CronJobService) {}

  @Get()
  list(@Param('accountId') id: string, @Req() req: AuthedRequest) {
    return this.service.list(req.user.id, { kind: 'account', id });
  }

  @Put(':key')
  save(
    @Param('accountId') id: string,
    @Param('key') key: string,
    @Body() dto: SaveCronJobDto,
    @Req() req: AuthedRequest,
  ) {
    return this.service.save(req.user.id, { kind: 'account', id }, key, dto);
  }

  /** Pausar ou retomar sem perder o intervalo. */
  @Put(':key/enabled')
  setEnabled(
    @Param('accountId') id: string,
    @Param('key') key: string,
    @Body() dto: SetCronJobEnabledDto,
    @Req() req: AuthedRequest,
  ) {
    return this.service.setEnabled(
      req.user.id,
      { kind: 'account', id },
      key,
      dto.enabled,
    );
  }

  /** Corre já, em segundo plano: devolve logo (com "a correr"). */
  @Post(':key/run')
  run(
    @Param('accountId') id: string,
    @Param('key') key: string,
    @Req() req: AuthedRequest,
  ) {
    return this.service.runNow(req.user.id, { kind: 'account', id }, key);
  }
}

/** Os cron jobs de um servidor Proxmox (ex.: o aviso de disco quase cheio). */
@Controller('servers/:serverId/cron-jobs')
@UseGuards(JwtAuthGuard)
export class ServerCronJobController {
  constructor(private readonly service: CronJobService) {}

  @Get()
  list(@Param('serverId') id: string, @Req() req: AuthedRequest) {
    return this.service.list(req.user.id, { kind: 'server', id });
  }

  @Put(':key')
  save(
    @Param('serverId') id: string,
    @Param('key') key: string,
    @Body() dto: SaveCronJobDto,
    @Req() req: AuthedRequest,
  ) {
    return this.service.save(req.user.id, { kind: 'server', id }, key, dto);
  }

  /** Pausar ou retomar sem perder o intervalo. */
  @Put(':key/enabled')
  setEnabled(
    @Param('serverId') id: string,
    @Param('key') key: string,
    @Body() dto: SetCronJobEnabledDto,
    @Req() req: AuthedRequest,
  ) {
    return this.service.setEnabled(
      req.user.id,
      { kind: 'server', id },
      key,
      dto.enabled,
    );
  }

  /** Corre já, em segundo plano: devolve logo (com "a correr"). */
  @Post(':key/run')
  run(
    @Param('serverId') id: string,
    @Param('key') key: string,
    @Req() req: AuthedRequest,
  ) {
    return this.service.runNow(req.user.id, { kind: 'server', id }, key);
  }
}
