import { Module } from '@nestjs/common';
import { EmailRuleService } from './email-rule.service';
import { EmailRuleController } from './email-rule.controller';
import { PrismaEmailRuleRepository } from './repositories/prisma/prisma-email-rule-repository';
import { ConnectedAccountModule } from 'src/connected-account/connected-account.module';

@Module({
  imports: [ConnectedAccountModule],
  controllers: [EmailRuleController],
  providers: [
    EmailRuleService,
    {
      provide: PrismaEmailRuleRepository,
      useClass: PrismaEmailRuleRepository,
    },
  ],
  exports: [PrismaEmailRuleRepository],
})
export class EmailRuleModule {}
