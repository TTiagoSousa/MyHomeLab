import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { StructureService } from './structure.service';
import { SaveStructureDto } from './dto/save-structure.dto';
import { GenerateStructureDto } from './dto/generate-structure.dto';

@Controller('structure')
@UseGuards(JwtAuthGuard)
export class StructureController {
  constructor(private readonly structure: StructureService) {}

  @Get(':houseId')
  view(
    @Param('houseId') houseId: string,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.structure.view(req.user.id, houseId);
  }

  @Get(':houseId/status')
  status(
    @Param('houseId') houseId: string,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.structure.status(req.user.id, houseId);
  }

  @Put(':houseId')
  async save(
    @Param('houseId') houseId: string,
    @Body() dto: SaveStructureDto,
    @Req() req: Request & { user: JwtPayload },
  ) {
    await this.structure.save(req.user.id, houseId, dto, { from: 'user' });
    return this.structure.view(req.user.id, houseId);
  }

  @Post(':houseId/generate')
  @HttpCode(202)
  generate(
    @Param('houseId') houseId: string,
    @Body() dto: GenerateStructureDto,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.structure.generate(req.user.id, houseId, dto.request);
  }
}
