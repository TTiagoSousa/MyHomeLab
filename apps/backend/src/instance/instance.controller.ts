import { Body, Controller, Get, Patch, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { Role } from 'src/generated/prisma/client/client';
import { InstanceService } from './instance.service';
import { SetInstanceModeDto } from './dto/set-instance-mode.dto';

@Controller('instance')
@UseGuards(JwtAuthGuard, RolesGuard)
export class InstanceController {
  constructor(private readonly instance: InstanceService) {}

  /** Em espera ou ativa (o aviso no topo do site é para todos). */
  @Get()
  status() {
    return this.instance.status();
  }

  /** Pôr em espera ou ativar — só administradores. */
  @Patch()
  @Roles(Role.ADMIN)
  setMode(
    @Req() req: Request & { user: JwtPayload },
    @Body() dto: SetInstanceModeDto,
  ) {
    return this.instance.setMode(req.user.id, dto);
  }
}
