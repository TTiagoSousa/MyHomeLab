import { HouseRepository } from '../repositories/house-repository';
import { findHouse } from './findHouse';

// Os servidores e os routers da casa ficam "Sem casa" (FK SetNull), não se apagam.
export async function deleteHouse(
  id: string,
  userId: string,
  repository: Pick<HouseRepository, 'findById' | 'delete'>,
) {
  await findHouse(id, userId, repository);
  await repository.delete(id);
}
