import { House } from 'src/generated/prisma/client/client';

export type HouseWithCounts = House & {
  _count: { servers: number; accounts: number };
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
}
