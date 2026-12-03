import { Module } from '@nestjs/common';
import { AiCredentialModule } from 'src/ai-credential/ai-credential.module';
import { UserMemoryController } from './user-memory.controller';
import { UserMemoryService } from './user-memory.service';
import { PrismaUserMemoryRepository } from './repositories/prisma/prisma-user-memory-repository';

@Module({
  imports: [AiCredentialModule],
  controllers: [UserMemoryController],
  providers: [UserMemoryService, PrismaUserMemoryRepository],
  exports: [UserMemoryService],
})
export class UserMemoryModule {}
