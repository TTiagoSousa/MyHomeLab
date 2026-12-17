import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { dropSession } from 'src/assistant/chatSessions';
import { ResetUserDto } from '../dto/reset-user.dto';
import { PrismaUserResetRepository } from '../repositories/prisma/prisma-user-reset-repository';
import {
  clearResetFailures,
  recordResetFailure,
  resetWaitMinutes,
} from './resetAttempts';

export const RESET_CONFIRM_WORD = 'APAGAR';

export interface ResetDeps {
  compare: (password: string, hash: string) => Promise<boolean>;
  dropSession: (conversationId: string) => Promise<void>;
  /** O trabalho dele que só se vê em memória: o chat, os backups, as sincronizações. */
  liveWork: (userId: string) => Promise<string[]>;
}

const defaultDeps: ResetDeps = {
  compare: (password, hash) => bcrypt.compare(password, hash),
  dropSession,
  liveWork: () => Promise.resolve([]),
};

/**
 * "Repor tudo": apaga os dados dele (ligações, automação, conteúdo, saúde, agentes) e
 * deixa só a conta, como uma instalação nova. Pede "APAGAR" e a password, e não corre com
 * trabalho dele a meio. Não mexe nos serviços externos (o Gmail, o Google Calendar, o
 * Proxmox… ficam como estão) nem revoga os tokens do Google: a Google revoga a autorização
 * inteira do cliente para esse email, e outra instalação com o mesmo cliente perdia-a.
 * As pastas das sessões do chat (no disco) apagam-se no fim, sem parar se alguma falhar.
 */
export async function resetUserData(
  userId: string,
  dto: ResetUserDto,
  repository: PrismaUserResetRepository,
  partialDeps: Partial<ResetDeps> = {},
): Promise<{ ok: true }> {
  const deps = { ...defaultDeps, ...partialDeps };
  const wait = resetWaitMinutes(userId);
  if (wait) {
    throw new HttpException(
      `Demasiadas palavras-passe erradas. Tenta outra vez daqui a ${wait} min.`,
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }
  if (dto.confirm.trim() !== RESET_CONFIRM_WORD) {
    throw new BadRequestException(
      `Escreve ${RESET_CONFIRM_WORD} para confirmar.`,
    );
  }
  const hash = await repository.passwordHash(userId);
  if (!hash) throw new NotFoundException('Utilizador não encontrado.');
  if (!(await deps.compare(dto.password, hash))) {
    recordResetFailure(userId);
    throw new ForbiddenException('A palavra-passe não está certa.');
  }
  clearResetFailures(userId);
  const running = [
    ...(await repository.runningWork(userId)),
    ...(await deps.liveWork(userId)),
  ];
  if (running.length) {
    throw new ConflictException(
      `Ainda está a correr: ${running.join(', ')}. Espera que acabe e tenta outra vez.`,
    );
  }
  const conversations = await repository.conversationIds(userId);
  await repository.wipe(userId);
  await Promise.all(
    conversations.map((id) => deps.dropSession(id).catch(() => undefined)),
  );
  return { ok: true };
}
