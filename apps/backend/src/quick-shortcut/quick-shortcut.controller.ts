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
import { QuickShortcutService } from './quick-shortcut.service';
import { CreateQuickShortcutDto } from './dto/create-quick-shortcut.dto';
import { UpdateQuickShortcutDto } from './dto/update-quick-shortcut.dto';
import { ReorderQuickShortcutsDto } from './dto/reorder-quick-shortcuts.dto';

type AuthedRequest = Request & { user: JwtPayload };

@Controller('quick-shortcuts')
@UseGuards(JwtAuthGuard)
export class QuickShortcutController {
  constructor(private readonly quickShortcuts: QuickShortcutService) {}

  /** `today` é o dia local do telemóvel (AAAA-MM-DD), para os números de hoje. */
  @Get()
  findAll(
    @Query('today') today: string | undefined,
    @Req() req: AuthedRequest,
  ) {
    return this.quickShortcuts.findAll(req.user.id, today);
  }

  @Post()
  create(@Body() dto: CreateQuickShortcutDto, @Req() req: AuthedRequest) {
    return this.quickShortcuts.create(dto, req.user.id);
  }

  @Patch('reorder')
  reorder(@Body() dto: ReorderQuickShortcutsDto, @Req() req: AuthedRequest) {
    return this.quickShortcuts.reorder(dto.ids, req.user.id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateQuickShortcutDto,
    @Req() req: AuthedRequest,
  ) {
    return this.quickShortcuts.update(id, dto, req.user.id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string, @Req() req: AuthedRequest) {
    return this.quickShortcuts.remove(id, req.user.id);
  }
}
