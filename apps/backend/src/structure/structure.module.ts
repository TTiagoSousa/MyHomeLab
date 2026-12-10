import { Module } from '@nestjs/common';
import { ServerConnectionModule } from 'src/server-connection/server-connection.module';
import { ConnectedAccountModule } from 'src/connected-account/connected-account.module';
import { DocsModule } from 'src/docs/docs.module';
import { AiCredentialModule } from 'src/ai-credential/ai-credential.module';
import { StructureController } from './structure.controller';
import { StructureService } from './structure.service';

@Module({
  imports: [
    ServerConnectionModule,
    ConnectedAccountModule,
    DocsModule,
    AiCredentialModule,
  ],
  controllers: [StructureController],
  providers: [StructureService],
  exports: [StructureService],
})
export class StructureModule {}
