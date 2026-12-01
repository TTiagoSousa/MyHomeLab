import { HouseWithCounts } from '../repositories/house-repository';

export function toHouseView(house: HouseWithCounts) {
  return {
    id: house.id,
    name: house.name,
    address: house.address,
    serverCount: house._count.servers,
    routerCount: house._count.accounts,
    createdAt: house.createdAt,
    updatedAt: house.updatedAt,
  };
}
