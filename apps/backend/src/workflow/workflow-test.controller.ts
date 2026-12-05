import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import {
  IsArray,
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { WorkflowService } from './workflow.service';
import { WorkflowEngine } from './engine/workflow.engine';
import { parseGraph } from './helpers/parseGraph';
import { RunOutputs } from './helpers/renderTemplate';

type AuthedRequest = Request & { user: JwtPayload };

export class TestNodeDto {
  @IsString()
  @MaxLength(40)
  nodeId!: string;

  @IsArray()
  nodes!: unknown[];

  @IsArray()
  edges!: unknown[];

  /** O que os testes de passos anteriores deram, por id do nó. */
  @IsOptional()
  @IsObject()
  inputs?: RunOutputs;

  /** Simular os passos que mudam coisas (por omissão sim). */
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}

export class SimulateWorkflowDto {
  @IsOptional()
  @IsArray()
  nodes?: unknown[];

  @IsOptional()
  @IsArray()
  edges?: unknown[];

  /** Os dados com que o "Quando" começa (como no "Correr com dados"). */
  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;
}

/** O "Testar passo", o "Simular tudo" e os dados de exemplo (o que cada nó deu da última vez). */
@Controller('workflows')
@UseGuards(JwtAuthGuard)
export class WorkflowTestController {
  constructor(
    private readonly workflows: WorkflowService,
    private readonly engine: WorkflowEngine,
  ) {}

  @Get(':id/samples')
  async samples(@Param('id') id: string, @Req() req: AuthedRequest) {
    await this.workflows.get(req.user.id, id);
    return this.engine.samples(id);
  }

  @Post(':id/test-node')
  @HttpCode(200)
  async test(
    @Param('id') id: string,
    @Body() dto: TestNodeDto,
    @Req() req: AuthedRequest,
  ) {
    const workflow = await this.workflows.get(req.user.id, id);
    const graph = parseGraph(dto.nodes, dto.edges);
    try {
      return await this.engine.testNode(
        req.user.id,
        workflow,
        graph,
        dto.nodeId,
        dto.inputs ?? {},
        dto.dryRun !== false,
      );
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  /** "Simular tudo": o desenho do editor corre todo em simulação; nada fica guardado. */
  @Post(':id/simulate')
  @HttpCode(200)
  async simulate(
    @Param('id') id: string,
    @Body() dto: SimulateWorkflowDto,
    @Req() req: AuthedRequest,
  ) {
    try {
      return await this.workflows.simulate(req.user.id, id, dto);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new BadRequestException(
        error instanceof Error ? error.message : String(error),
      );
    }
  }
}
