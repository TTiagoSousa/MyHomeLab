import { Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { userHasRunningTurn } from 'src/assistant/chatTurns';
import { BackupService } from 'src/backup/backup.service';
import { CalendarSyncService } from 'src/calendar-sync/calendar-sync.service';
import { TodoSyncService } from 'src/todo-sync/todo-sync.service';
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
  private readonly logger = new Logger(UserService.name);

  constructor(
    private readonly userRepository: PrismaUserRepository,
    private readonly resetRepository: PrismaUserResetRepository,
    private readonly moduleRef: ModuleRef,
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
    const result = await resetUserData(userId, dto, this.resetRepository, {
      liveWork: (id) => this.liveWork(id),
    });
    this.logger.warn(
      `Repor tudo: os dados do utilizador ${userId} foram apagados.`,
    );
    return result;
  }

  /**
   * O trabalho dele que só existe em memória (não há linha na base a dizer "a correr"):
   * uma volta do chat, um backup, a sincronização do Calendário ou das Tarefas. Os
   * serviços vêm pelo ModuleRef para o módulo do utilizador não ter de os importar.
   */
  private async liveWork(userId: string): Promise<string[]> {
    const found: string[] = [];
    if (userHasRunningTurn(userId)) found.push('uma conversa do Jarvis');
    const backups = this.optional(BackupService);
    if (backups) {
      const jobs = await this.resetRepository.backupJobIds(userId);
      if (jobs.some((id) => backups.isRunning(id))) found.push('um backup');
    }
    const calendar = this.optional(CalendarSyncService);
    if (calendar && (await calendar.overview(userId)).running) {
      found.push('a sincronização do Calendário');
    }
    const todos = this.optional(TodoSyncService);
    if (todos && (await todos.overview(userId)).running) {
      found.push('a sincronização das Tarefas');
    }
    return found;
  }

  private optional<T>(type: new (...args: never[]) => T): T | null {
    try {
      return this.moduleRef.get(type, { strict: false });
    } catch {
      return null;
    }
  }
}
