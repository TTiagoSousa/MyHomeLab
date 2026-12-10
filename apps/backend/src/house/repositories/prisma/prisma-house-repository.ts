import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { House, HouseRoom } from 'src/generated/prisma/client/client';
import { HouseRepository, HouseWithCounts } from '../house-repository';

@Injectable()
export class PrismaHouseRepository implements HouseRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findById(id: string): Promise<House | null> {
    return this.prisma.house.findUnique({ where: { id } });
  }

  async findByUserAndName(userId: string, name: string): Promise<House | null> {
    return this.prisma.house.findUnique({
      where: { userId_name: { userId, name } },
    });
  }

  // Os routers são contas ligadas (TP-Link); o contador conta todas as contas da
  // casa, mas na prática só os routers têm casa.
  async findAllByUserWithCounts(userId: string): Promise<HouseWithCounts[]> {
    return this.prisma.house.findMany({
      where: { userId },
      include: {
        _count: { select: { servers: true, accounts: true } },
        rooms: {
          select: {
            id: true,
            name: true,
            _count: { select: { servers: true, accounts: true } },
          },
          orderBy: { name: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async create(data: {
    userId: string;
    name: string;
    address: string | null;
  }): Promise<House> {
    return this.prisma.house.create({ data });
  }

  async update(
    id: string,
    data: { name?: string; address?: string | null },
  ): Promise<House> {
    return this.prisma.house.update({ where: { id }, data });
  }

  // As FKs dos servidores e das contas são SetNull: apagar a casa só os desliga.
  async delete(id: string): Promise<void> {
    await this.prisma.house.delete({ where: { id } });
  }

  async findRoomById(id: string): Promise<HouseRoom | null> {
    return this.prisma.houseRoom.findUnique({ where: { id } });
  }

  async findRoomByName(
    houseId: string,
    name: string,
  ): Promise<HouseRoom | null> {
    return this.prisma.houseRoom.findUnique({
      where: { houseId_name: { houseId, name } },
    });
  }

  async createRoom(data: {
    houseId: string;
    name: string;
  }): Promise<HouseRoom> {
    return this.prisma.houseRoom.create({ data });
  }

  async updateRoom(id: string, data: { name: string }): Promise<HouseRoom> {
    return this.prisma.houseRoom.update({ where: { id }, data });
  }

  // Os servidores e os routers da divisão ficam só na casa (FK SetNull).
  async deleteRoom(id: string): Promise<void> {
    await this.prisma.houseRoom.delete({ where: { id } });
  }
}
