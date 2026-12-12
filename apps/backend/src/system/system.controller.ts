import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { Role } from 'src/generated/prisma/client/client';
import { SystemService } from './system.service';
import { StatusService } from './status.service';
import { RequestUpdateDto } from './dto/request-update.dto';

// Versão instalada, releases e atualizações — só para administradores.
@Controller('system')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class SystemController {
  constructor(
    private readonly systemService: SystemService,
    private readonly statusService: StatusService,
  ) {}

  /** O estado do próprio MyHomeLab (Admin → Estado). */
  @Get('status')
  status() {
    return this.statusService.status();
  }

  /** Base de dados, migrações aplicadas, idade do backup, disco e Claude Code. */
  @Get('health')
  health() {
    return this.statusService.health();
  }

  @Get('version')
  // lang: pt-PT, en ou es — a língua das notas (qualquer outro valor dá inglês).
  version(@Query('lang') lang?: string) {
    return this.systemService.version(lang);
  }

  @Get('releases')
  releases(@Query('refresh') refresh?: string, @Query('lang') lang?: string) {
    return this.systemService.releases(refresh === '1', lang);
  }

  @Post('update')
  @HttpCode(202)
  update(@Body() dto: RequestUpdateDto) {
    return this.systemService.update(dto.version);
  }

  @Get('update/status')
  updateStatus() {
    return this.systemService.updateStatus();
  }
}
