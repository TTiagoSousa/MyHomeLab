import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { House } from 'src/generated/prisma/client/client';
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
      include: { _count: { select: { servers: true, accounts: true } } },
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
}
