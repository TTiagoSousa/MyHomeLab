import { Module } from '@nestjs/common';
import { ConnectedAccountModule } from 'src/connected-account/connected-account.module';
import { MailController } from './mail.controller';
import { MailService } from './mail.service';
import { PrismaMailboxRepository } from './repositories/prisma/prisma-mailbox-repository';
import { MailboxSyncService } from './sync/mailbox-sync.service';
import { MailboxSyncScheduler } from './sync/mailbox-sync.scheduler';

@Module({
  imports: [ConnectedAccountModule],
  controllers: [MailController],
  providers: [
    MailService,
    PrismaMailboxRepository,
    MailboxSyncService,
    MailboxSyncScheduler,
  ],
})
export class MailModule {}
