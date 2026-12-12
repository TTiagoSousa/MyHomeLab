import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { UserRepository } from '../user-repository';
import { Role, User } from 'src/generated/prisma/client/client';

@Injectable()
export class PrismaUserRepository implements UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByUsername(username: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { username } });
  }

  async create(data: {
    username: string;
    hashedPassword: string;
    role: Role;
  }): Promise<User> {
    return this.prisma.user.create({ data });
  }

  async findById(id: string): Promise<Omit<User, 'hashedPassword'> | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        username: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    }) as Promise<Omit<User, 'hashedPassword'> | null>;
  }

  async findAll(): Promise<Omit<User, 'hashedPassword'>[]> {
    return this.prisma.user.findMany({
      select: {
        id: true,
        username: true,
        role: true,
        createdAt: true,
        updatedAt: true,
      },
    }) as Promise<Omit<User, 'hashedPassword'>[]>;
  }

  /**
   * Cria o primeiro utilizador só se ainda não houver nenhum, numa transação com um
   * trinco da base de dados: dois registos ao mesmo tempo numa instalação nova ficavam
   * os dois ADMIN. Devolve null se já havia utilizadores.
   */
  async createFirstAdmin(data: {
    username: string;
    hashedPassword: string;
  }): Promise<User | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('myhomelab:first-user'))`;
      if ((await tx.user.count()) > 0) return null;
      return tx.user.create({ data: { ...data, role: Role.ADMIN } });
    });
  }

  async count(): Promise<number> {
    return this.prisma.user.count();
  }

  /** O que o JwtStrategy confirma a cada pedido: que existe, o role e o tokenVersion. */
  async findSessionById(
    id: string,
  ): Promise<Pick<User, 'id' | 'username' | 'role' | 'tokenVersion'> | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, username: true, role: true, tokenVersion: true },
    });
  }

  async incrementTokenVersion(id: string): Promise<void> {
    await this.prisma.user.update({
      where: { id },
      data: { tokenVersion: { increment: 1 } },
    });
  }
}
