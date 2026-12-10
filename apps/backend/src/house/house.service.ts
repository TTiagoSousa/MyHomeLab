import { Injectable } from '@nestjs/common';
import { PrismaHouseRepository } from './repositories/prisma/prisma-house-repository';
import { CreateHouseDto } from './dto/create-house.dto';
import { UpdateHouseDto } from './dto/update-house.dto';
import { findAllHouses } from './helpers/findAllHouses';
import { createHouse } from './helpers/createHouse';
import { updateHouse } from './helpers/updateHouse';
import { deleteHouse } from './helpers/deleteHouse';
import { createHouseRoom } from './helpers/createHouseRoom';
import { updateHouseRoom } from './helpers/updateHouseRoom';
import { deleteHouseRoom } from './helpers/deleteHouseRoom';

@Injectable()
export class HouseService {
  constructor(private readonly houseRepository: PrismaHouseRepository) {}

  findAll(userId: string) {
    return findAllHouses(userId, this.houseRepository);
  }

  create(dto: CreateHouseDto, userId: string) {
    return createHouse(dto, userId, this.houseRepository);
  }

  update(id: string, dto: UpdateHouseDto, userId: string) {
    return updateHouse(id, dto, userId, this.houseRepository);
  }

  remove(id: string, userId: string) {
    return deleteHouse(id, userId, this.houseRepository);
  }

  createRoom(houseId: string, name: string, userId: string) {
    return createHouseRoom(houseId, name, userId, this.houseRepository);
  }

  updateRoom(houseId: string, roomId: string, name: string, userId: string) {
    return updateHouseRoom(houseId, roomId, name, userId, this.houseRepository);
  }

  removeRoom(houseId: string, roomId: string, userId: string) {
    return deleteHouseRoom(houseId, roomId, userId, this.houseRepository);
  }
}
