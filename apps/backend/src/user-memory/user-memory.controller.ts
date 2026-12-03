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
import { UserMemoryService } from './user-memory.service';
import { CreateMemoryDto } from './dto/create-memory.dto';
import { UpdateMemoryDto } from './dto/update-memory.dto';
import { MemorySettingsDto } from './dto/memory-settings.dto';

type AuthRequest = Request & { user: JwtPayload };

@Controller('assistant/memory')
@UseGuards(JwtAuthGuard)
export class UserMemoryController {
  constructor(private readonly memory: UserMemoryService) {}

  @Get()
  list(@Req() req: AuthRequest) {
    return this.memory.list(req.user.id);
  }

  @Post()
  create(@Body() dto: CreateMemoryDto, @Req() req: AuthRequest) {
    return this.memory.create(req.user.id, dto);
  }

  @Patch('settings')
  settings(@Body() dto: MemorySettingsDto, @Req() req: AuthRequest) {
    return this.memory.setEnabled(req.user.id, dto.enabled);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateMemoryDto,
    @Req() req: AuthRequest,
  ) {
    return this.memory.update(req.user.id, id, dto);
  }

  @Delete()
  clear(@Req() req: AuthRequest) {
    return this.memory.clear(req.user.id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string, @Req() req: AuthRequest) {
    return this.memory.remove(req.user.id, id);
  }
}
