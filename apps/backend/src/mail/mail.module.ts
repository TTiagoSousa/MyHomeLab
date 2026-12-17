import { Module } from '@nestjs/common';
import { ConnectedAccountModule } from 'src/connected-account/connected-account.module';
import { MailController } from './mail.controller';
import { MailService } from './mail.service';

@Module({
  imports: [ConnectedAccountModule],
  controllers: [MailController],
  providers: [MailService],
})
export class MailModule {}
