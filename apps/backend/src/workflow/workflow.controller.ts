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
import { WorkflowService } from './workflow.service';
import {
  ListWorkflowRunsQueryDto,
  ListWorkflowsQueryDto,
  SaveWorkflowDto,
} from './dto/workflow.dto';

type AuthedRequest = Request & { user: JwtPayload };

/** Os workflows de quem tem a sessão aberta, as execuções e a Agenda. */
@Controller('workflows')
@UseGuards(JwtAuthGuard)
export class WorkflowController {
  constructor(private readonly workflows: WorkflowService) {}

  @Get()
  list(@Query() query: ListWorkflowsQueryDto, @Req() req: AuthedRequest) {
    return this.workflows.list(req.user.id, query.projectId);
  }

  @Get('agenda')
  agenda(@Req() req: AuthedRequest) {
    return this.workflows.agenda(req.user.id);
  }

  @Get('runs')
  runs(@Query() query: ListWorkflowRunsQueryDto, @Req() req: AuthedRequest) {
    return this.workflows.runs(req.user.id, query);
  }

  @Get('runs/:runId')
  run(@Param('runId') runId: string, @Req() req: AuthedRequest) {
    return this.workflows.runWithLogs(req.user.id, runId);
  }

  @Post('runs/:runId/cancel')
  @HttpCode(200)
  cancel(@Param('runId') runId: string, @Req() req: AuthedRequest) {
    return this.workflows.cancelRun(req.user.id, runId);
  }

  /** Continuar a partir do passo que falhou, com o que os outros já tinham dado. */
  @Post('runs/:runId/retry')
  @HttpCode(200)
  retry(@Param('runId') runId: string, @Req() req: AuthedRequest) {
    return this.workflows.restartRun(req.user.id, runId, 'retry');
  }

  /** Correr de novo do início, com os mesmos dados do gatilho. */
  @Post('runs/:runId/rerun')
  @HttpCode(200)
  rerun(@Param('runId') runId: string, @Req() req: AuthedRequest) {
    return this.workflows.restartRun(req.user.id, runId, 'rerun');
  }

  @Post('runs/:runId/resume')
  @HttpCode(200)
  resume(@Param('runId') runId: string, @Req() req: AuthedRequest) {
    return this.workflows.resumeRun(req.user.id, runId);
  }

  @Get(':id')
  get(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.workflows.get(req.user.id, id);
  }

  @Post()
  create(@Body() dto: SaveWorkflowDto, @Req() req: AuthedRequest) {
    return this.workflows.create(req.user.id, dto);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: SaveWorkflowDto,
    @Req() req: AuthedRequest,
  ) {
    return this.workflows.update(req.user.id, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.workflows.remove(req.user.id, id);
  }

  @Post(':id/duplicate')
  @HttpCode(200)
  duplicate(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.workflows.duplicate(req.user.id, id);
  }

  /** "Correr agora": uma execução na fila; o runner começa-a em segundos. */
  @Post(':id/run')
  @HttpCode(200)
  runNow(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.workflows.startRun(req.user.id, id, 'manual');
  }
}
