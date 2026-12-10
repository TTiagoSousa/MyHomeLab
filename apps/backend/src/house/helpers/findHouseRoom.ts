import { NotFoundException } from '@nestjs/common';
import { HouseRepository } from '../repositories/house-repository';
import { findHouse } from './findHouse';

/** A divisão, só se for dessa casa e a casa for do utilizador. */
export async function findHouseRoom(
  houseId: string,
  roomId: string,
  userId: string,
  repository: Pick<HouseRepository, 'findById' | 'findRoomById'>,
) {
  await findHouse(houseId, userId, repository);
  const room = await repository.findRoomById(roomId);
  if (!room || room.houseId !== houseId)
    throw new NotFoundException('Divisão não encontrada');
  return room;
}
