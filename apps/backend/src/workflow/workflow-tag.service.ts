import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from 'src/generated/prisma/client/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { tagIcon, tagName } from './helpers/workflowTagFields';

export interface WorkflowTagInput {
  name?: string;
  icon?: string;
}

/** As etiquetas dos workflows: cada utilizador tem as suas, partilhadas pelos workflows dele. */
@Injectable()
export class WorkflowTagService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string) {
    return this.prisma.workflowTag.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, icon: true },
    });
  }

  async create(userId: string, input: WorkflowTagInput) {
    const name = tagName(input.name);
    if (!name) throw new BadRequestException('Dá um nome à etiqueta.');
    return this.save(() =>
      this.prisma.workflowTag.create({
        data: { userId, name, icon: tagIcon(input.icon) },
        select: { id: true, name: true, icon: true },
      }),
    );
  }

  async update(userId: string, id: string, input: WorkflowTagInput) {
    await this.owned(userId, id);
    const name = input.name !== undefined ? tagName(input.name) : undefined;
    if (name === '') throw new BadRequestException('Dá um nome à etiqueta.');
    return this.save(() =>
      this.prisma.workflowTag.update({
        where: { id },
        data: {
          ...(name ? { name } : {}),
          ...(input.icon !== undefined ? { icon: tagIcon(input.icon) } : {}),
        },
        select: { id: true, name: true, icon: true },
      }),
    );
  }

  /** Apaga a etiqueta e tira-a dos workflows que a tinham. */
  async remove(userId: string, id: string): Promise<void> {
    await this.owned(userId, id);
    await this.prisma.$transaction([
      this.prisma
        .$executeRaw`UPDATE "Workflow" SET "tagIds" = array_remove("tagIds", ${id}) WHERE "userId" = ${userId} AND ${id} = ANY("tagIds")`,
      this.prisma.workflowTag.delete({ where: { id } }),
    ]);
  }

  private async owned(userId: string, id: string) {
    const tag = await this.prisma.workflowTag.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!tag) throw new NotFoundException('Essa etiqueta não existe.');
  }

  private async save<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Já tens uma etiqueta com esse nome.');
      }
      throw error;
    }
  }
}
