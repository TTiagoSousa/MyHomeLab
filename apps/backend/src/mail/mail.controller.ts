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
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import {
  ListMailThreadsQueryDto,
  MailAccountQueryDto,
  MailAttachmentQueryDto,
  MailLabelCountsQueryDto,
  MailThreadQueryDto,
  ModifyMailThreadsDto,
  SaveMailLabelDto,
  SendMailDto,
} from './dto/mail.dto';
import { MailService } from './mail.service';
import { MAIL_MAX_ATTACHMENT_BYTES } from './helpers/sendMail';
import { MailUploadSizeInterceptor } from './mail-upload-size.interceptor';
import { GmailInteractiveInterceptor } from './gmail-interactive.interceptor';

type AuthedRequest = Request & { user: JwtPayload };

/** Quantos ficheiros se podem anexar de uma vez. */
const MAX_FILES = 20;

/** O Email: a caixa das contas Gmail ligadas de quem tem a sessão aberta. */
@Controller('mail')
@UseGuards(JwtAuthGuard)
@UseInterceptors(GmailInteractiveInterceptor)
export class MailController {
  constructor(private readonly mail: MailService) {}

  @Get('labels')
  labels(@Query() query: MailAccountQueryDto, @Req() req: AuthedRequest) {
    return this.mail.labels(req.user.id, query.accountId);
  }

  /** ?items=<conta>:<etiqueta>,… — os números das etiquetas dele que aparecem. */
  @Get('labels/counts')
  labelCounts(
    @Query() query: MailLabelCountsQueryDto,
    @Req() req: AuthedRequest,
  ) {
    return this.mail.labelCounts(req.user.id, query.items);
  }

  /** O estado da cópia do email na base, de cada conta. */
  @Get('sync')
  syncStatus(@Req() req: AuthedRequest) {
    return this.mail.syncStatus(req.user.id);
  }

  @Get('unread')
  unread(@Req() req: AuthedRequest) {
    return this.mail.unread(req.user.id);
  }

  @Get('overview')
  overview(@Query() query: MailAccountQueryDto, @Req() req: AuthedRequest) {
    return this.mail.overview(req.user.id, query.accountId);
  }

  @Get('threads')
  threads(@Query() query: ListMailThreadsQueryDto, @Req() req: AuthedRequest) {
    return this.mail.threads(req.user.id, query);
  }

  @Get(':accountId/threads/:threadId')
  thread(
    @Param('accountId') accountId: string,
    @Param('threadId') threadId: string,
    @Query() query: MailThreadQueryDto,
    @Req() req: AuthedRequest,
  ) {
    return this.mail.thread(
      req.user.id,
      accountId,
      threadId,
      query.markRead !== false,
    );
  }

  /** Um anexo: imagens e PDF abrem no browser, o resto descarrega-se (nunca corre na API). */
  @Get(':accountId/messages/:messageId/attachments/:attachmentId')
  @Header('X-Content-Type-Options', 'nosniff')
  async attachment(
    @Param('accountId') accountId: string,
    @Param('messageId') messageId: string,
    @Param('attachmentId') attachmentId: string,
    @Query() query: MailAttachmentQueryDto,
    @Req() req: AuthedRequest,
  ) {
    const data = await this.mail.attachment(
      req.user.id,
      accountId,
      messageId,
      attachmentId,
    );
    const mimeType = query.mimeType ?? '';
    const inline = /^(image\/(png|jpe?g|gif|webp)|application\/pdf)$/.test(
      mimeType,
    );
    const name = (query.filename ?? 'anexo').replace(/[\r\n"]/g, '');
    return new StreamableFile(data, {
      type: inline ? mimeType : 'application/octet-stream',
      disposition: `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
    });
  }

  @Post('modify')
  @HttpCode(200)
  modify(@Body() dto: ModifyMailThreadsDto, @Req() req: AuthedRequest) {
    return this.mail.modify(req.user.id, dto.threads, dto.action, {
      add: dto.addLabelIds,
      remove: dto.removeLabelIds,
    });
  }

  /** O envio, em multipart: os campos do email e os anexos no campo "files". */
  @Post(':accountId/send')
  @HttpCode(200)
  @UseInterceptors(
    MailUploadSizeInterceptor,
    FilesInterceptor('files', MAX_FILES, {
      limits: { fileSize: MAIL_MAX_ATTACHMENT_BYTES },
    }),
  )
  send(
    @Param('accountId') accountId: string,
    @Body() dto: SendMailDto,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @Req() req: AuthedRequest,
  ) {
    return this.mail.send(req.user.id, accountId, {
      to: dto.to,
      cc: dto.cc,
      bcc: dto.bcc,
      subject: dto.subject,
      text: dto.text,
      replyToMessageId: dto.replyToMessageId,
      forwardMessageId: dto.forwardMessageId,
      forwardAttachments: dto.forwardAttachments,
      files: (files ?? []).map((file) => ({
        filename: Buffer.from(file.originalname, 'latin1').toString('utf8'),
        mimeType: file.mimetype,
        data: file.buffer,
      })),
    });
  }

  @Post(':accountId/labels')
  createLabel(
    @Param('accountId') accountId: string,
    @Body() dto: SaveMailLabelDto,
    @Req() req: AuthedRequest,
  ) {
    return this.mail.saveLabel(req.user.id, accountId, dto);
  }

  @Patch(':accountId/labels/:labelId')
  updateLabel(
    @Param('accountId') accountId: string,
    @Param('labelId') labelId: string,
    @Body() dto: SaveMailLabelDto,
    @Req() req: AuthedRequest,
  ) {
    return this.mail.saveLabel(req.user.id, accountId, dto, labelId);
  }

  @Delete(':accountId/labels/:labelId')
  @HttpCode(204)
  async deleteLabel(
    @Param('accountId') accountId: string,
    @Param('labelId') labelId: string,
    @Req() req: AuthedRequest,
  ) {
    await this.mail.deleteLabel(req.user.id, accountId, labelId);
  }
}
