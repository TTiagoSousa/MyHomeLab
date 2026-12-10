import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { ChatApprovalService } from './chat-approval.service';
import {
  ApproveChatApprovalDto,
  ChatPermissionsQueryDto,
  ForgetRuleQueryDto,
  SetPermissionModeDto,
} from './dto/chat-permissions.dto';

type AuthedRequest = Request & { user: JwtPayload };

/** Os cartões do chat: o que os agentes querem fazer e espera pelo sim dele. */
@Controller('chat-approvals')
@UseGuards(JwtAuthGuard)
export class ChatApprovalController {
  constructor(private readonly approvals: ChatApprovalService) {}

  @Get()
  pending(
    @Req() req: AuthedRequest,
    @Query('conversationId') conversationId?: string,
  ) {
    return this.approvals.pending(req.user.id, conversationId || undefined);
  }

  /** O modo das permissões desta conversa e as regras "não perguntes mais". */
  @Get('permissions')
  permissions(
    @Req() req: AuthedRequest,
    @Query() query: ChatPermissionsQueryDto,
  ) {
    return this.approvals.permissions(req.user.id, query.conversationId);
  }

  /** O seletor: Perguntar ou Auto. */
  @Put('permissions')
  async setMode(
    @Req() req: AuthedRequest,
    @Query() query: ChatPermissionsQueryDto,
    @Body() body: SetPermissionModeDto,
  ) {
    await this.approvals.setMode(req.user.id, query.conversationId, body.mode);
    return this.approvals.permissions(req.user.id, query.conversationId);
  }

  /** Esquece uma regra "não perguntes mais" (ou todas). */
  @Delete('permissions/rules')
  @HttpCode(200)
  forgetRule(@Req() req: AuthedRequest, @Query() query: ForgetRuleQueryDto) {
    return this.approvals.forgetRule(
      req.user.id,
      query.conversationId,
      query.key,
    );
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() body: ApproveChatApprovalDto,
  ) {
    return this.approvals.approve(req.user.id, id, body?.remember === true);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@Req() req: AuthedRequest, @Param('id') id: string) {
    return this.approvals.reject(req.user.id, id);
  }
}
