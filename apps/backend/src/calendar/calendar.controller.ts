import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import {
  CreateCalendarDto,
  CreateEventDto,
  DeleteEventQueryDto,
  ListEventsQueryDto,
  SubscribeCalendarDto,
  UpdateCalendarDto,
  UpdateEventDto,
  UpdateEventQueryDto,
} from './dto/calendar.dto';
import { CalendarService } from './calendar.service';
import { CalendarSubscriptionService } from './calendar-subscription.service';

type AuthedRequest = Request & { user: JwtPayload };

/** O Calendário de quem tem a sessão aberta. */
@Controller('calendar')
@UseGuards(JwtAuthGuard)
export class CalendarController {
  constructor(
    private readonly calendar: CalendarService,
    private readonly subscriptions: CalendarSubscriptionService,
  ) {}

  /** Os calendários, com quantos eventos tem cada um. */
  @Get('calendars')
  calendars(@Req() req: AuthedRequest) {
    return this.calendar.calendars(req.user.id);
  }

  @Post('calendars')
  createCalendar(@Body() dto: CreateCalendarDto, @Req() req: AuthedRequest) {
    return this.calendar.createCalendar(req.user.id, dto);
  }

  @Patch('calendars/:id')
  updateCalendar(
    @Param('id') id: string,
    @Body() dto: UpdateCalendarDto,
    @Req() req: AuthedRequest,
  ) {
    return this.calendar.updateCalendar(req.user.id, id, dto);
  }

  /** Subscreve um calendário .ics (só leitura). */
  @Post('subscriptions')
  subscribe(@Body() dto: SubscribeCalendarDto, @Req() req: AuthedRequest) {
    return this.subscriptions.subscribe(req.user.id, dto);
  }

  /** Vai buscar já uma subscrição. */
  @Post('calendars/:id/refresh')
  refresh(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.subscriptions.refresh(req.user.id, id);
  }

  /** As etiquetas usadas, com quantos eventos tem cada uma. */
  @Get('tags')
  tags(@Req() req: AuthedRequest) {
    return this.calendar.tags(req.user.id);
  }

  /** Apaga o calendário e os eventos dele. */
  @Delete('calendars/:id')
  @HttpCode(204)
  deleteCalendar(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.calendar.deleteCalendar(req.user.id, id);
  }

  /** As ocorrências entre `from` e `to` (as séries já repetidas). */
  @Get('events')
  events(@Query() query: ListEventsQueryDto, @Req() req: AuthedRequest) {
    return this.calendar.events(req.user.id, query);
  }

  @Get('events/:id')
  get(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.calendar.get(req.user.id, id);
  }

  @Post('events')
  create(@Body() dto: CreateEventDto, @Req() req: AuthedRequest) {
    return this.calendar.create(req.user.id, dto);
  }

  @Patch('events/:id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateEventDto,
    @Query() query: UpdateEventQueryDto,
    @Req() req: AuthedRequest,
  ) {
    return this.calendar.update(req.user.id, id, dto, query.occurrence);
  }

  /** Apaga o evento (ou, com `occurrence`, só essa ocorrência da série). */
  @Delete('events/:id')
  @HttpCode(204)
  async remove(
    @Param('id') id: string,
    @Query() query: DeleteEventQueryDto,
    @Req() req: AuthedRequest,
  ) {
    await this.calendar.remove(req.user.id, id, query.occurrence);
  }
}
