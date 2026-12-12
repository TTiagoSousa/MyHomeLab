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
  ImportWorkflowDto,
  ListWorkflowRunsQueryDto,
  ListWorkflowsQueryDto,
  RunWorkflowDto,
  SaveWorkflowDto,
  SaveWorkflowTagDto,
  TemplateWorkflowDto,
} from './dto/workflow.dto';
import { WorkflowTagService } from './workflow-tag.service';

type AuthedRequest = Request & { user: JwtPayload };

/** Os workflows de quem tem a sessão aberta, as execuções, as versões, os modelos e a Agenda. */
@Controller('workflows')
@UseGuards(JwtAuthGuard)
export class WorkflowController {
  constructor(
    private readonly workflows: WorkflowService,
    private readonly tags: WorkflowTagService,
  ) {}

  @Get()
  list(@Query() query: ListWorkflowsQueryDto, @Req() req: AuthedRequest) {
    return this.workflows.list(req.user.id, query.projectId);
  }

  @Get('agenda')
  agenda(@Req() req: AuthedRequest) {
    return this.workflows.agenda(req.user.id);
  }

  /** As etiquetas de quem tem a sessão aberta (para pôr nos workflows e filtrar). */
  @Get('tags')
  listTags(@Req() req: AuthedRequest) {
    return this.tags.list(req.user.id);
  }

  @Post('tags')
  createTag(@Body() dto: SaveWorkflowTagDto, @Req() req: AuthedRequest) {
    return this.tags.create(req.user.id, dto);
  }

  @Patch('tags/:tagId')
  updateTag(
    @Param('tagId') tagId: string,
    @Body() dto: SaveWorkflowTagDto,
    @Req() req: AuthedRequest,
  ) {
    return this.tags.update(req.user.id, tagId, dto);
  }

  /** Apaga a etiqueta e tira-a dos workflows que a tinham. */
  @Delete('tags/:tagId')
  @HttpCode(204)
  removeTag(@Param('tagId') tagId: string, @Req() req: AuthedRequest) {
    return this.tags.remove(req.user.id, tagId);
  }

  /** Os modelos de "Começar de um modelo". */
  @Get('templates')
  templates() {
    return this.workflows.templates();
  }

  /** Um workflow novo (desligado) a partir de um modelo. */
  @Post('templates/:key')
  fromTemplate(
    @Param('key') key: string,
    @Body() dto: TemplateWorkflowDto,
    @Req() req: AuthedRequest,
  ) {
    return this.workflows.createFromTemplate(req.user.id, key, dto);
  }

  /** Um workflow exportado: o desenho é validado e fica desligado. */
  @Post('import')
  importWorkflow(@Body() dto: ImportWorkflowDto, @Req() req: AuthedRequest) {
    return this.workflows.importWorkflow(req.user.id, dto.workflow);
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

  @Get(':id/versions')
  versions(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.workflows.versions(req.user.id, id);
  }

  /** Volta a uma versão do desenho (guardar a seguir não é preciso: fica já). */
  @Post(':id/versions/:versionId/restore')
  @HttpCode(200)
  restoreVersion(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.workflows.restoreVersion(req.user.id, id, versionId);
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

  /** "Correr agora" (com dados, opcional): uma execução na fila; o runner começa-a em segundos. */
  @Post(':id/run')
  @HttpCode(200)
  runNow(
    @Param('id') id: string,
    @Body() dto: RunWorkflowDto,
    @Req() req: AuthedRequest,
  ) {
    return this.workflows.startRun(
      req.user.id,
      id,
      'manual',
      dto.data && Object.keys(dto.data).length ? { data: dto.data } : {},
    );
  }
}
