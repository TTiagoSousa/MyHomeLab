import { ConflictException } from '@nestjs/common';
import { HouseRepository } from '../repositories/house-repository';
import { findHouseRoom } from './findHouseRoom';
import { roomName } from './roomName';

export async function updateHouseRoom(
  houseId: string,
  roomId: string,
  name: string,
  userId: string,
  repository: Pick<
    HouseRepository,
    'findById' | 'findRoomById' | 'findRoomByName' | 'updateRoom'
  >,
) {
  await findHouseRoom(houseId, roomId, userId, repository);
  const clean = roomName(name);
  const other = await repository.findRoomByName(houseId, clean);
  if (other && other.id !== roomId)
    throw new ConflictException('Essa casa já tem uma divisão com esse nome.');
  return repository.updateRoom(roomId, { name: clean });
}
