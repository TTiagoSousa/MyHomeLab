import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { McpServerService } from './mcp-server.service';
import {
  CreateMcpServerDto,
  ProbeMcpServerDto,
  UpdateMcpServerDto,
} from './dto/mcp-server.dto';

type AuthedRequest = Request & { user: JwtPayload };

/** Os MCP do MyHomeLab que não são de apps (Apps ligadas → MCP do MyHomeLab). */
@Controller('mcp-servers')
@UseGuards(JwtAuthGuard)
export class McpServerController {
  constructor(private readonly servers: McpServerService) {}

  @Get()
  list(@Req() req: AuthedRequest) {
    return this.servers.list(req.user.id);
  }

  @Post('probe')
  @HttpCode(200)
  probe(@Body() dto: ProbeMcpServerDto, @Req() req: AuthedRequest) {
    return this.servers.probe(req.user.role, dto);
  }

  @Post()
  create(@Body() dto: CreateMcpServerDto, @Req() req: AuthedRequest) {
    return this.servers.create(req.user.id, req.user.role, dto);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateMcpServerDto,
    @Req() req: AuthedRequest,
  ) {
    return this.servers.update(req.user.id, req.user.role, id, dto);
  }

  @Post(':id/test')
  @HttpCode(200)
  test(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.servers.test(req.user.id, id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.servers.remove(req.user.id, id);
  }
}
