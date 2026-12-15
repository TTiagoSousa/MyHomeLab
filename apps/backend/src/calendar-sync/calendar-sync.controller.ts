import {
  Body,
  Controller,
  Delete,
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
import {
  SaveCalendarSyncGroupDto,
  CalendarSyncSettingDto,
} from './dto/calendar-sync.dto';
import { CalendarSyncService } from './calendar-sync.service';

type AuthedRequest = Request & { user: JwtPayload };

/** A sincronização do Calendário (Calendário → Sincronização). */
@Controller('calendar-sync')
@UseGuards(JwtAuthGuard)
export class CalendarSyncController {
  constructor(private readonly sync: CalendarSyncService) {}

  /** O interruptor, o intervalo, os calendários daqui, as contas e os grupos. */
  @Get()
  overview(@Req() req: AuthedRequest) {
    return this.sync.overview(req.user.id);
  }

  @Put('setting')
  setting(@Body() dto: CalendarSyncSettingDto, @Req() req: AuthedRequest) {
    return this.sync.saveSetting(req.user.id, dto);
  }

  @Get('accounts/:id/lists')
  remoteLists(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.sync.remoteLists(req.user.id, id);
  }

  @Post('groups')
  createGroup(
    @Body() dto: SaveCalendarSyncGroupDto,
    @Req() req: AuthedRequest,
  ) {
    return this.sync.saveGroup(req.user.id, dto);
  }

  @Put('groups/:id')
  updateGroup(
    @Param('id') id: string,
    @Body() dto: SaveCalendarSyncGroupDto,
    @Req() req: AuthedRequest,
  ) {
    return this.sync.saveGroup(req.user.id, dto, id);
  }

  /** Desfaz o grupo; os eventos ficam em todo o lado. */
  @Delete('groups/:id')
  removeGroup(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.sync.removeGroup(req.user.id, id);
  }

  /** Sincroniza já (espera que acabe e devolve o estado novo). */
  @Post('run')
  run(@Req() req: AuthedRequest) {
    return this.sync.runNow(req.user.id);
  }
}
