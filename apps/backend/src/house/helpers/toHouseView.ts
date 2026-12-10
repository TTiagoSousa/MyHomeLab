import { HouseWithCounts } from '../repositories/house-repository';

export function toHouseView(house: HouseWithCounts) {
  return {
    id: house.id,
    name: house.name,
    address: house.address,
    serverCount: house._count.servers,
    routerCount: house._count.accounts,
    rooms: (house.rooms ?? []).map((room) => ({
      id: room.id,
      name: room.name,
      serverCount: room._count.servers,
      routerCount: room._count.accounts,
    })),
    createdAt: house.createdAt,
    updatedAt: house.updatedAt,
  };
}
