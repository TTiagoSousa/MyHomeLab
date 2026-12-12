import { PrismaEmailRuleRepository } from '../repositories/prisma/prisma-email-rule-repository';
import { CreateEmailRuleDto } from '../dto/create-email-rule.dto';
import { BadRequestException } from '@nestjs/common';
import { assertSafePatterns } from './assertSafePatterns';
import { ruleHasAction } from './ruleHasAction';

export const NO_ACTION_MESSAGE =
  'A regra não faz nada aos emails: escolhe pelo menos uma ação (etiqueta, marcar, arquivar ou parar aqui).';
import { ruleAutoName } from './ruleAutoName';

export async function createEmailRule(
  accountId: string,
  dto: CreateEmailRuleDto,
  emailRuleRepository: PrismaEmailRuleRepository,
) {
  assertSafePatterns(dto);
  if (!ruleHasAction(dto)) throw new BadRequestException(NO_ACTION_MESSAGE);
  const order = await emailRuleRepository.countByAccount(accountId);
  return emailRuleRepository.create({
    ...dto,
    name: dto.name?.trim() || ruleAutoName(dto),
    accountId,
    order,
  });
}
