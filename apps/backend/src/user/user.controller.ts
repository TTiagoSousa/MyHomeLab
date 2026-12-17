import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Request } from 'express';
import { UserService } from './user.service';
import { JwtAuthGuard } from 'src/auth/guards/jwt-auth.guard';
import { JwtPayload } from 'src/auth/jwt-payload.interface';
import { RolesGuard } from 'src/auth/guards/roles.guard';
import { Roles } from 'src/auth/decorators/roles.decorator';
import { Role } from 'src/generated/prisma/client/client';
import { AdminCreateUserDto } from './dto/admin-create-user.dto';
import { ResetUserDto } from './dto/reset-user.dto';

@Controller('user')
@UseGuards(JwtAuthGuard)
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Get('me')
  findCurrent(@Req() req: Request & { user: JwtPayload }) {
    return this.userService.findCurrent(req.user.id);
  }

  /** O que o "Repor tudo" apaga (as contagens da janela de confirmação). */
  @Get('me/reset')
  resetSummary(@Req() req: Request & { user: JwtPayload }) {
    return this.userService.resetSummary(req.user.id);
  }

  /** "Repor tudo": apaga os dados dele e deixa só a conta. */
  @Post('me/reset')
  @HttpCode(200)
  reset(@Req() req: Request & { user: JwtPayload }, @Body() dto: ResetUserDto) {
    return this.userService.reset(req.user.id, dto);
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Get()
  findAll() {
    return this.userService.findAll();
  }

  @UseGuards(RolesGuard)
  @Roles(Role.ADMIN)
  @Post()
  create(@Body() dto: AdminCreateUserDto) {
    return this.userService.create(dto);
  }
}
