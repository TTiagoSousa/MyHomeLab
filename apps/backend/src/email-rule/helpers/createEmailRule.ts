import { PrismaEmailRuleRepository } from '../repositories/prisma/prisma-email-rule-repository';
import { CreateEmailRuleDto } from '../dto/create-email-rule.dto';
import { assertSafePatterns } from './assertSafePatterns';
import { ruleAutoName } from './ruleAutoName';

export async function createEmailRule(
  accountId: string,
  dto: CreateEmailRuleDto,
  emailRuleRepository: PrismaEmailRuleRepository,
) {
  assertSafePatterns(dto);
  const order = await emailRuleRepository.countByAccount(accountId);
  return emailRuleRepository.create({
    ...dto,
    name: dto.name?.trim() || ruleAutoName(dto),
    accountId,
    order,
  });
}
