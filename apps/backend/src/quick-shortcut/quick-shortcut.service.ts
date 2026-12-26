import { Injectable } from '@nestjs/common';
import { PrismaQuickShortcutRepository } from './repositories/prisma/prisma-quick-shortcut-repository';
import { CreateQuickShortcutDto } from './dto/create-quick-shortcut.dto';
import { UpdateQuickShortcutDto } from './dto/update-quick-shortcut.dto';
import { listQuickShortcuts } from './helpers/listQuickShortcuts';
import { createQuickShortcut } from './helpers/createQuickShortcut';
import { updateQuickShortcut } from './helpers/updateQuickShortcut';
import { deleteQuickShortcut } from './helpers/deleteQuickShortcut';
import { reorderQuickShortcuts } from './helpers/reorderQuickShortcuts';

/**
 * Os atalhos de registo rápido da app (café, água, peso, humor). Só guardam o
 * que registar: o registo em si vai pelas rotas da Saúde, como no site.
 */
@Injectable()
export class QuickShortcutService {
  constructor(private readonly repository: PrismaQuickShortcutRepository) {}

  findAll(userId: string, today?: string) {
    return listQuickShortcuts(userId, today, this.repository);
  }

  create(dto: CreateQuickShortcutDto, userId: string) {
    return createQuickShortcut(dto, userId, this.repository);
  }

  update(id: string, dto: UpdateQuickShortcutDto, userId: string) {
    return updateQuickShortcut(id, dto, userId, this.repository);
  }

  remove(id: string, userId: string) {
    return deleteQuickShortcut(id, userId, this.repository);
  }

  reorder(ids: string[], userId: string) {
    return reorderQuickShortcuts(ids, userId, this.repository);
  }
}
