import { Injectable, OnApplicationShutdown } from '@nestjs/common';
import { PrismaClient } from 'src/generated/prisma/client/client';
import { PrismaPg } from '@prisma/adapter-pg';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnApplicationShutdown
{
  constructor() {
    const adapter = new PrismaPg({
      connectionString: process.env.DATABASE_URL as string,
      max: 20,
    });
    super({ adapter });
  }

  /** Fecha as ligações ao Postgres no fim da paragem (depois dos onModuleDestroy de todos). */
  async onApplicationShutdown() {
    await this.$disconnect();
  }
}
