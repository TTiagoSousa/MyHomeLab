import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { HealthDocumentsService } from './health-documents.service';
import { HealthHistoryService } from './health-history.service';
import { SaveHealthDocumentDto } from './save-health-document.dto';

type AuthedRequest = Request & { user: JwtPayload };

/** Um PDF ou uma fotografia de um documento; 15 MB chega com folga. */
const MAX_FILE_SIZE = 15 * 1024 * 1024;

/** O histórico de saúde (Saúde → Histórico): a linha do tempo de tudo. */
@Controller('health/history')
@UseGuards(JwtAuthGuard)
export class HealthHistoryController {
  constructor(private readonly history: HealthHistoryService) {}

  @Get()
  list(@Req() req: AuthedRequest) {
    return this.history.history(req.user.id);
  }
}

/** Os documentos de saúde (Saúde → Documentos → Outros) e a leitura de um ficheiro. */
@Controller('health/documents')
@UseGuards(JwtAuthGuard)
export class HealthDocumentsController {
  constructor(private readonly documents: HealthDocumentsService) {}

  @Get()
  list(@Req() req: AuthedRequest) {
    return this.documents.list(req.user.id);
  }

  /** Diz o que é o ficheiro (análises, exame ou outro) e devolve um rascunho. */
  @Post('read')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_SIZE } }),
  )
  read(@UploadedFile() file: Express.Multer.File, @Req() req: AuthedRequest) {
    return this.documents.read(req.user.id, file);
  }

  @Post()
  create(@Body() dto: SaveHealthDocumentDto, @Req() req: AuthedRequest) {
    return this.documents.create(req.user.id, dto);
  }

  @Put(':id')
  update(
    @Param('id') id: string,
    @Body() dto: SaveHealthDocumentDto,
    @Req() req: AuthedRequest,
  ) {
    return this.documents.update(req.user.id, id, dto);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.documents.remove(req.user.id, id);
  }

  @Post(':id/file')
  @HttpCode(200)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: MAX_FILE_SIZE } }),
  )
  attach(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthedRequest,
  ) {
    return this.documents.attachFile(req.user.id, id, file);
  }

  @Get(':id/file')
  async file(@Param('id') id: string, @Req() req: AuthedRequest) {
    const { buffer, fileName, mime } = await this.documents.file(
      req.user.id,
      id,
    );
    return new StreamableFile(buffer, {
      type: mime,
      disposition: `inline; filename="${encodeURIComponent(fileName)}"`,
    });
  }
}
