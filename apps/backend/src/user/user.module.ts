import { Module } from '@nestjs/common';
import { UserService } from './user.service';
import { UserController } from './user.controller';
import { PrismaUserRepository } from './repositories/prisma/prisma-user-repository';
import { PrismaUserResetRepository } from './repositories/prisma/prisma-user-reset-repository';

@Module({
  controllers: [UserController],
  providers: [
    UserService,
    {
      provide: PrismaUserRepository,
      useClass: PrismaUserRepository,
    },
    PrismaUserResetRepository,
  ],
  exports: [PrismaUserRepository],
})
export class UserModule {}
