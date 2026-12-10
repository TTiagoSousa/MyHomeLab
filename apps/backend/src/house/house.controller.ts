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
import { HouseService } from './house.service';
import { CreateHouseDto } from './dto/create-house.dto';
import { UpdateHouseDto } from './dto/update-house.dto';
import { HouseRoomDto } from './dto/house-room.dto';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';

@Controller('houses')
@UseGuards(JwtAuthGuard)
export class HouseController {
  constructor(private readonly houseService: HouseService) {}

  @Get()
  findAll(@Req() req: Request & { user: JwtPayload }) {
    return this.houseService.findAll(req.user.id);
  }

  @Post()
  create(
    @Body() dto: CreateHouseDto,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.houseService.create(dto, req.user.id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateHouseDto,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.houseService.update(id, dto, req.user.id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@Param('id') id: string, @Req() req: Request & { user: JwtPayload }) {
    return this.houseService.remove(id, req.user.id);
  }

  @Post(':id/rooms')
  createRoom(
    @Param('id') id: string,
    @Body() dto: HouseRoomDto,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.houseService.createRoom(id, dto.name, req.user.id);
  }

  @Patch(':id/rooms/:roomId')
  updateRoom(
    @Param('id') id: string,
    @Param('roomId') roomId: string,
    @Body() dto: HouseRoomDto,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.houseService.updateRoom(id, roomId, dto.name, req.user.id);
  }

  @Delete(':id/rooms/:roomId')
  @HttpCode(204)
  removeRoom(
    @Param('id') id: string,
    @Param('roomId') roomId: string,
    @Req() req: Request & { user: JwtPayload },
  ) {
    return this.houseService.removeRoom(id, roomId, req.user.id);
  }
}
