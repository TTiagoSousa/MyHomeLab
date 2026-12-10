import { House, HouseRoom } from 'src/generated/prisma/client/client';

export type RoomWithCounts = Pick<HouseRoom, 'id' | 'name'> & {
  _count: { servers: number; accounts: number };
};

export type HouseWithCounts = House & {
  _count: { servers: number; accounts: number };
  rooms?: RoomWithCounts[];
};

export interface HouseRepository {
  findById(id: string): Promise<House | null>;
  findByUserAndName(userId: string, name: string): Promise<House | null>;
  findAllByUserWithCounts(userId: string): Promise<HouseWithCounts[]>;
  create(data: {
    userId: string;
    name: string;
    address: string | null;
  }): Promise<House>;
  update(
    id: string,
    data: { name?: string; address?: string | null },
  ): Promise<House>;
  delete(id: string): Promise<void>;
  findRoomById(id: string): Promise<HouseRoom | null>;
  findRoomByName(houseId: string, name: string): Promise<HouseRoom | null>;
  createRoom(data: { houseId: string; name: string }): Promise<HouseRoom>;
  updateRoom(id: string, data: { name: string }): Promise<HouseRoom>;
  deleteRoom(id: string): Promise<void>;
}
