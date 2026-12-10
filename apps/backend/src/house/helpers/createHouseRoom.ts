import { ConflictException } from '@nestjs/common';
import { HouseRepository } from '../repositories/house-repository';
import { findHouse } from './findHouse';
import { roomName } from './roomName';

export async function createHouseRoom(
  houseId: string,
  name: string,
  userId: string,
  repository: Pick<
    HouseRepository,
    'findById' | 'findRoomByName' | 'createRoom'
  >,
) {
  await findHouse(houseId, userId, repository);
  const clean = roomName(name);
  if (await repository.findRoomByName(houseId, clean))
    throw new ConflictException('Essa casa já tem uma divisão com esse nome.');
  return repository.createRoom({ houseId, name: clean });
}
