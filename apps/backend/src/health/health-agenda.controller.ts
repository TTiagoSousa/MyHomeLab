import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { HealthAgendaService } from './health-agenda.service';
import { HealthDayService } from './health-day.service';
import { HealthTodayService } from './health-today.service';
import { HealthSettingsService } from './health-settings.service';
import { MedicationDosesService } from './medication-doses.service';
import {
  RestockMedicationDto,
  SaveMedicationDoseDto,
} from './dto/save-medication-dose.dto';
import { SaveHealthSettingsDto } from './dto/save-health-settings.dto';

type AuthedRequest = Request & { user: JwtPayload };

/** A agenda de saúde (para os avisos da app), o Dia, as tomas dos medicamentos e as definições. */
@Controller('health')
@UseGuards(JwtAuthGuard)
export class HealthAgendaController {
  constructor(
    private readonly agenda: HealthAgendaService,
    private readonly doses: MedicationDosesService,
    private readonly settings: HealthSettingsService,
    private readonly days: HealthDayService,
    private readonly todayPage: HealthTodayService,
  ) {}

  @Get('today')
  todayOverview(@Req() req: AuthedRequest) {
    return this.todayPage.today(req.user.id);
  }

  @Get('day/:day')
  day(@Param('day') day: string, @Req() req: AuthedRequest) {
    return this.days.day(req.user.id, day);
  }

  @Get('month/:month')
  month(@Param('month') month: string, @Req() req: AuthedRequest) {
    return this.days.month(req.user.id, month);
  }

  @Get('agenda')
  agendaItems(
    @Query('days', new DefaultValuePipe(7), ParseIntPipe) days: number,
    @Req() req: AuthedRequest,
  ) {
    return this.agenda.agenda(req.user.id, Math.min(Math.max(days, 1), 30));
  }

  @Get('medications/today')
  today(@Req() req: AuthedRequest) {
    return this.doses.today(req.user.id);
  }

  @Get('medications/:id/doses')
  history(
    @Param('id') id: string,
    @Query('days', new DefaultValuePipe(30), ParseIntPipe) days: number,
    @Req() req: AuthedRequest,
  ) {
    return this.doses.history(
      req.user.id,
      id,
      Math.min(Math.max(days, 1), 365),
    );
  }

  @Post('medications/:id/doses')
  recordDose(
    @Param('id') id: string,
    @Body() dto: SaveMedicationDoseDto,
    @Req() req: AuthedRequest,
  ) {
    return this.doses.record(req.user.id, id, dto);
  }

  @Delete('medications/doses/:doseId')
  undoDose(@Param('doseId') doseId: string, @Req() req: AuthedRequest) {
    return this.doses.undo(req.user.id, doseId);
  }

  @Post('medications/:id/restock')
  restock(
    @Param('id') id: string,
    @Body() dto: RestockMedicationDto,
    @Req() req: AuthedRequest,
  ) {
    return this.doses.restock(req.user.id, id, dto.units);
  }

  @Get('settings')
  getSettings(@Req() req: AuthedRequest) {
    return this.settings.get(req.user.id);
  }

  @Put('settings')
  saveSettings(@Body() dto: SaveHealthSettingsDto, @Req() req: AuthedRequest) {
    return this.settings.save(req.user.id, dto);
  }
}
