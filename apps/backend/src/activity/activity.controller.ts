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
import { ActivityService } from './activity.service';
import {
  SaveActivityCategoryDto,
  SaveActivityDto,
  SaveActivityGoalDto,
  SaveActivitySessionDto,
  StartActivitySessionDto,
} from './dto/activity.dto';

type AuthedRequest = Request & { user: JwtPayload };

/** As atividades pessoais: categorias, atividades, sessões e obrigações. */
@Controller('activities')
@UseGuards(JwtAuthGuard)
export class ActivityController {
  constructor(private readonly activities: ActivityService) {}

  @Get()
  overview(@Req() req: AuthedRequest) {
    return this.activities.overview(req.user.id);
  }

  @Post('categories')
  createCategory(
    @Body() dto: SaveActivityCategoryDto,
    @Req() req: AuthedRequest,
  ) {
    return this.activities.saveCategory(req.user.id, dto);
  }

  @Put('categories/:id')
  updateCategory(
    @Param('id') id: string,
    @Body() dto: SaveActivityCategoryDto,
    @Req() req: AuthedRequest,
  ) {
    return this.activities.saveCategory(req.user.id, dto, id);
  }

  @Delete('categories/:id')
  removeCategory(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.activities.removeCategory(req.user.id, id);
  }

  @Post('goals')
  createGoal(@Body() dto: SaveActivityGoalDto, @Req() req: AuthedRequest) {
    return this.activities.saveGoal(req.user.id, dto);
  }

  @Put('goals/:id')
  updateGoal(
    @Param('id') id: string,
    @Body() dto: SaveActivityGoalDto,
    @Req() req: AuthedRequest,
  ) {
    return this.activities.saveGoal(req.user.id, dto, id);
  }

  @Delete('goals/:id')
  removeGoal(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.activities.removeGoal(req.user.id, id);
  }

  @Post('sessions')
  createSession(
    @Body() dto: SaveActivitySessionDto,
    @Req() req: AuthedRequest,
  ) {
    return this.activities.saveSession(req.user.id, dto);
  }

  @Post('sessions/start')
  start(@Body() dto: StartActivitySessionDto, @Req() req: AuthedRequest) {
    return this.activities.start(req.user.id, dto);
  }

  @Post('sessions/:id/stop')
  stop(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.activities.stop(req.user.id, id);
  }

  @Get('sessions/:id')
  session(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.activities.sessionDetail(req.user.id, id);
  }

  @Put('sessions/:id')
  updateSession(
    @Param('id') id: string,
    @Body() dto: SaveActivitySessionDto,
    @Req() req: AuthedRequest,
  ) {
    return this.activities.saveSession(req.user.id, dto, id);
  }

  @Delete('sessions/:id')
  removeSession(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.activities.removeSession(req.user.id, id);
  }

  @Post()
  createActivity(@Body() dto: SaveActivityDto, @Req() req: AuthedRequest) {
    return this.activities.saveActivity(req.user.id, dto);
  }

  @Put(':id')
  updateActivity(
    @Param('id') id: string,
    @Body() dto: SaveActivityDto,
    @Req() req: AuthedRequest,
  ) {
    return this.activities.saveActivity(req.user.id, dto, id);
  }

  @Delete(':id')
  removeActivity(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.activities.removeActivity(req.user.id, id);
  }
}
