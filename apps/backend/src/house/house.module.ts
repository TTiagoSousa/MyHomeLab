import { Module } from '@nestjs/common';
import { HouseController } from './house.controller';
import { HouseService } from './house.service';
import { PrismaHouseRepository } from './repositories/prisma/prisma-house-repository';

@Module({
  controllers: [HouseController],
  providers: [HouseService, PrismaHouseRepository],
  exports: [PrismaHouseRepository],
})
export class HouseModule {}
