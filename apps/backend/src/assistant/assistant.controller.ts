import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';
import {
  MAX_CHAT_FILES,
  MAX_CHAT_FILE_BYTES,
} from 'src/chat-file/chat-file.service';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { AssistantService } from './assistant.service';
import {
  AskAssistantDto,
  ContinueAfterCardDto,
  CreateConversationDto,
  RenameConversationDto,
} from './dto/ask-assistant.dto';
import { PreviewStyleDto } from './dto/preview-style.dto';

const CONVERSATIONS_PAGE = 200;
const CONVERSATIONS_MAX = 2000;

@Controller('assistant')
@UseGuards(JwtAuthGuard)
export class AssistantController {
  constructor(private readonly assistantService: AssistantService) {}

  /** `?limit=` (200 por omissão, até 2000): a lista cresce com "Mostrar mais". */
  @Get('conversations')
  conversations(
    @Req() req: Request & { user: JwtPayload },
    @Query('limit') limit?: string,
  ) {
    const parsed = Number(limit);
    const take =
      Number.isInteger(parsed) && parsed > 0
        ? Math.min(parsed, CONVERSATIONS_MAX)
        : CONVERSATIONS_PAGE;
    return this.assistantService.conversations(req.user.id, take);
  }

  /**
   * Uma conversa nova, já com o título (o começo da primeira mensagem). A página cria-a
   * antes de mandar a mensagem: assim sabe sempre o id dela, mesmo que a ligação caia.
   */
  @Post('conversations')
  startConversation(
    @Body() dto: CreateConversationDto,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.assistantService.startConversation(
      req.user.id,
      dto.message ?? '',
    );
  }

  /** A conversa de uma tarefa do quadro (cria-a na primeira vez). */
  @Post('conversations/task/:taskId')
  taskConversation(
    @Param('taskId') taskId: string,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.assistantService.taskConversation(req.user.id, taskId);
  }

  /** O chat do diagrama de uma casa (cria-o na primeira vez). */
  @Post('conversations/structure/:houseId')
  structureConversation(
    @Param('houseId') houseId: string,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.assistantService.structureConversation(req.user.id, houseId);
  }

  @Get('conversations/:id/messages')
  conversationMessages(
    @Param('id') id: string,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.assistantService.conversationMessages(req.user.id, id);
  }

  /** Como vai a resposta desta conversa: na fila, a trabalhar (e em quê), ou parada. */
  @Get('conversations/:id/turn')
  turnStatus(
    @Param('id') id: string,
    @Req() req: Request & { user: JwtPayload },
    @Query('since') since?: string,
  ) {
    // Os passos ao vivo que mudaram desde este número (a página junta-os).
    const from = Number(since);
    return this.assistantService.turnStatus(
      req.user.id,
      id,
      Number.isFinite(from) && from > 0 ? from : 0,
    );
  }

  /** Ele aprovou um cartão no botão: o Jarvis continua o plano nesta conversa. */
  @Post('conversations/:id/continue')
  @HttpCode(200)
  continueAfterCard(
    @Param('id') id: string,
    @Body() dto: ContinueAfterCardDto,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.assistantService.continueAfterCard(
      req.user,
      id,
      dto.approvalId,
      dto.requestId,
    );
  }

  /** O "Parar": cancela a resposta que está a correr nesta conversa. */
  @Post('conversations/:id/stop')
  @HttpCode(200)
  stop(@Param('id') id: string, @Req() req: Request & { user: JwtPayload }) {
    return this.assistantService.stop(req.user.id, id);
  }

  @Patch('conversations/:id')
  renameConversation(
    @Param('id') id: string,
    @Body() dto: RenameConversationDto,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.assistantService.renameConversation(req.user.id, id, dto.title);
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  async deleteConversation(
    @Param('id') id: string,
    @Req() req: Request & { user: JwtPayload },
  ) {
    await this.assistantService.deleteConversation(req.user.id, id);
  }

  /** A mensagem, em JSON ou (com ficheiros) em multipart: o campo "files", até 5. */
  @Post('chat')
  @HttpCode(200)
  @UseInterceptors(
    FilesInterceptor('files', MAX_CHAT_FILES, {
      limits: { fileSize: MAX_CHAT_FILE_BYTES },
    }),
  )
  async chat(
    @Body() dto: AskAssistantDto,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.assistantService.ask(
      req.user,
      dto.message ?? '',
      {
        conversationId: dto.conversationId,
        newConversation: dto.newConversation,
      },
      files ?? [],
      dto.requestId,
    );
  }

  /** Um ficheiro que ele mandou no chat, para abrir ou descarregar. */
  @Get('files/:id')
  @Header('X-Content-Type-Options', 'nosniff')
  async file(
    @Param('id') id: string,
    @Req() req: Request & { user: JwtPayload },
  ) {
    const file = await this.assistantService.chatFile(req.user.id, id);
    // Só imagens e PDF abrem no browser; o resto descarrega-se, para um ficheiro não
    // correr código na origem da API.
    const inline = /^(image\/(png|jpe?g|gif|webp)|application\/pdf)$/.test(
      file.mimeType,
    );
    return new StreamableFile(Buffer.from(file.data), {
      type: inline ? file.mimeType : 'application/octet-stream',
      disposition: `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    });
  }

  /** Como ficaria a última resposta com estas instruções do Jarvis (sem as gravar). */
  @Post('preview-style')
  @HttpCode(200)
  async previewStyle(
    @Body() dto: PreviewStyleDto,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.assistantService.previewStyle(req.user, dto.customPrompt);
  }
}
