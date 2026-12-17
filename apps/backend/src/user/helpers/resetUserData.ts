import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { dropSession } from 'src/assistant/chatSessions';
import { ResetUserDto } from '../dto/reset-user.dto';
import { PrismaUserResetRepository } from '../repositories/prisma/prisma-user-reset-repository';

export const RESET_CONFIRM_WORD = 'APAGAR';

export interface ResetDeps {
  compare: (password: string, hash: string) => Promise<boolean>;
  dropSession: (conversationId: string) => Promise<void>;
}

const defaultDeps: ResetDeps = {
  compare: (password, hash) => bcrypt.compare(password, hash),
  dropSession,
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
  deps: ResetDeps = defaultDeps,
): Promise<{ ok: true }> {
  if (dto.confirm.trim() !== RESET_CONFIRM_WORD) {
    throw new BadRequestException(
      `Escreve ${RESET_CONFIRM_WORD} para confirmar.`,
    );
  }
  const hash = await repository.passwordHash(userId);
  if (!hash) throw new NotFoundException('Utilizador não encontrado.');
  if (!(await deps.compare(dto.password, hash))) {
    throw new ForbiddenException('A palavra-passe não está certa.');
  }
  const running = await repository.runningWork(userId);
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
