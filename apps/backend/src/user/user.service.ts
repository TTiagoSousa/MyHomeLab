import { Injectable } from '@nestjs/common';
import { PrismaUserRepository } from './repositories/prisma/prisma-user-repository';
import { findAllUsers } from './helpers/findAllUsers';
import { findCurrentUser } from './helpers/findCurrentUser';
import { createUserByAdmin } from './helpers/createUserByAdmin';
import { AdminCreateUserDto } from './dto/admin-create-user.dto';
import { ResetUserDto } from './dto/reset-user.dto';
import { PrismaUserResetRepository } from './repositories/prisma/prisma-user-reset-repository';
import { resetUserData } from './helpers/resetUserData';

@Injectable()
export class UserService {
  constructor(
    private readonly userRepository: PrismaUserRepository,
    private readonly resetRepository: PrismaUserResetRepository,
  ) {}

  async findAll() {
    return findAllUsers(this.userRepository);
  }

  async findCurrent(id: string) {
    return findCurrentUser(id, this.userRepository);
  }

  async create(dto: AdminCreateUserDto) {
    return createUserByAdmin(dto, this.userRepository);
  }

  async resetSummary(userId: string) {
    return this.resetRepository.summary(userId);
  }

  async reset(userId: string, dto: ResetUserDto) {
    return resetUserData(userId, dto, this.resetRepository);
  }
}
