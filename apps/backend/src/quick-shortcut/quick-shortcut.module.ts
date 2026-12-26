import { Module } from '@nestjs/common';
import { QuickShortcutController } from './quick-shortcut.controller';
import { QuickShortcutService } from './quick-shortcut.service';
import { PrismaQuickShortcutRepository } from './repositories/prisma/prisma-quick-shortcut-repository';

@Module({
  controllers: [QuickShortcutController],
  providers: [QuickShortcutService, PrismaQuickShortcutRepository],
})
export class QuickShortcutModule {}
