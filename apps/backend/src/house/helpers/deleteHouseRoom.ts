import { HouseRepository } from '../repositories/house-repository';
import { findHouseRoom } from './findHouseRoom';

// O que estava na divisão fica só na casa (FK SetNull), não se apaga.
export async function deleteHouseRoom(
  houseId: string,
  roomId: string,
  userId: string,
  repository: Pick<HouseRepository, 'findById' | 'findRoomById' | 'deleteRoom'>,
) {
  await findHouseRoom(houseId, roomId, userId, repository);
  await repository.deleteRoom(roomId);
}
