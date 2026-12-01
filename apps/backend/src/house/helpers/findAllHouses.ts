import { HouseRepository } from '../repositories/house-repository';
import { toHouseView } from './toHouseView';

export async function findAllHouses(
  userId: string,
  repository: Pick<HouseRepository, 'findAllByUserWithCounts'>,
) {
  const houses = await repository.findAllByUserWithCounts(userId);
  return houses.map(toHouseView);
}
