import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { DriveService } from './drive.service';
import {
  BrowseDriveQueryDto,
  CreateDriveLinkDto,
  DriveLinksQueryDto,
} from './dto/drive-link.dto';

type AuthedRequest = Request & { user: JwtPayload };

/** As pastas e os ficheiros do Drive ligados a projetos (só nesses o Jarvis altera). */
@Controller('google-drive')
@UseGuards(JwtAuthGuard)
export class GoogleDriveController {
  constructor(private readonly drive: DriveService) {}

  /** Todas as ligações (de todas as contas), ou só as de um projeto. */
  @Get('links')
  allLinks(@Query() query: DriveLinksQueryDto, @Req() req: AuthedRequest) {
    return this.drive.links(req.user.id, undefined, query.projectId);
  }

  @Get(':accountId/links')
  links(@Param('accountId') accountId: string, @Req() req: AuthedRequest) {
    return this.drive.links(req.user.id, accountId);
  }

  /** O explorador: uma página de uma pasta da conta e o caminho até ela. */
  @Get(':accountId/browse')
  browse(
    @Param('accountId') accountId: string,
    @Query() query: BrowseDriveQueryDto,
    @Req() req: AuthedRequest,
  ) {
    return this.drive.browse(
      req.user.id,
      accountId,
      query.folderId,
      query.pageToken,
    );
  }

  @Post(':accountId/links')
  link(
    @Param('accountId') accountId: string,
    @Body() dto: CreateDriveLinkDto,
    @Req() req: AuthedRequest,
  ) {
    return this.drive.link(req.user.id, accountId, dto);
  }

  @Delete('links/:id')
  @HttpCode(204)
  async unlink(@Param('id') id: string, @Req() req: AuthedRequest) {
    await this.drive.unlink(req.user.id, id);
  }
}
