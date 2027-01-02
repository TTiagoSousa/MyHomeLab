import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { RenphoService } from './renpho.service';
import { ConnectRenphoDto, UpdateRenphoDto } from './dto/renpho.dto';

type AuthedRequest = Request & { user: JwtPayload };

/** A ligação à RENPHO (Saúde → Importar dados de saúde → RENPHO). */
@Controller('health/renpho')
@UseGuards(JwtAuthGuard)
export class RenphoController {
  constructor(private readonly renpho: RenphoService) {}

  @Get()
  connection(@Req() req: AuthedRequest) {
    return this.renpho.connection(req.user.id);
  }

  @Post()
  @HttpCode(200)
  connect(@Body() dto: ConnectRenphoDto, @Req() req: AuthedRequest) {
    return this.renpho.connect(req.user.id, dto);
  }

  @Put()
  update(@Body() dto: UpdateRenphoDto, @Req() req: AuthedRequest) {
    return this.renpho.update(req.user.id, dto);
  }

  @Post('sync')
  @HttpCode(200)
  sync(@Req() req: AuthedRequest) {
    return this.renpho.syncNow(req.user.id);
  }

  @Delete()
  disconnect(
    @Query('removeEntries') removeEntries: string | undefined,
    @Req() req: AuthedRequest,
  ) {
    return this.renpho.disconnect(req.user.id, removeEntries === 'true');
  }
}
