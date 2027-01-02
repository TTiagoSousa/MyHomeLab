import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { HealthFilesService } from './health-files.service';
import { HealthProblemsService } from './health-problems.service';
import {
  HealthFileOwnerDto,
  SaveHealthFileDto,
} from './dto/save-health-file.dto';

type AuthedRequest = Request & { user: JwtPayload };

/** Uma foto do telemóvel ou uma imagem do CD do RX cabem em 25 MB. */
const MAX_FILE_SIZE = 25 * 1024 * 1024;

/** Os ficheiros da Saúde (imagens de exames, fotos do boletim) e a página de cada problema. */
@Controller('health')
@UseGuards(JwtAuthGuard)
export class HealthFilesController {
  constructor(
    private readonly files: HealthFilesService,
    private readonly problems: HealthProblemsService,
  ) {}

  @Get('files/:owner/:ownerId')
  list(
    @Param() params: HealthFileOwnerDto,
    @Param('ownerId') ownerId: string,
    @Req() req: AuthedRequest,
  ) {
    return this.files.list(req.user.id, params.owner, ownerId);
  }

  @Post('files/:owner/:ownerId')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'file', maxCount: 1 },
        { name: 'thumb', maxCount: 1 },
      ],
      { limits: { fileSize: MAX_FILE_SIZE } },
    ),
  )
  upload(
    @Param() params: HealthFileOwnerDto,
    @Param('ownerId') ownerId: string,
    @UploadedFiles()
    uploaded: { file?: Express.Multer.File[]; thumb?: Express.Multer.File[] },
    @Body() dto: SaveHealthFileDto,
    @Req() req: AuthedRequest,
  ) {
    return this.files.upload(
      req.user.id,
      params.owner,
      ownerId,
      uploaded?.file?.[0],
      uploaded?.thumb?.[0],
      { caption: dto.caption ?? undefined, takenOn: dto.takenOn ?? undefined },
    );
  }

  @Get('files/:id')
  async read(
    @Param('id') id: string,
    @Query('thumb') thumb: string | undefined,
    @Req() req: AuthedRequest,
  ) {
    const file = await this.files.read(req.user.id, id, thumb === '1');
    return new StreamableFile(file.buffer, {
      type: file.mime,
      disposition: `inline; filename="${encodeURIComponent(file.name)}"`,
    });
  }

  @Put('files/:id')
  update(
    @Param('id') id: string,
    @Body() dto: SaveHealthFileDto,
    @Req() req: AuthedRequest,
  ) {
    return this.files.update(req.user.id, id, dto);
  }

  @Delete('files/:id')
  remove(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.files.remove(req.user.id, id);
  }

  @Get('problems/:id')
  problem(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.problems.problem(req.user.id, id);
  }
}
