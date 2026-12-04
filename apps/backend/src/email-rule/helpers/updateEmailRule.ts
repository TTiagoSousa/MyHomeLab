import { PrismaEmailRuleRepository } from '../repositories/prisma/prisma-email-rule-repository';
import { UpdateEmailRuleDto } from '../dto/update-email-rule.dto';
import { findEmailRule } from './findEmailRule';
import { assertSafePatterns } from './assertSafePatterns';
import { ruleAutoName } from './ruleAutoName';

/**
 * Muda uma regra. O nome automático (o caminho das etiquetas) segue o caminho novo; um
 * nome vazio volta a ser automático; um nome escrito por ele fica como está.
 */
export async function updateEmailRule(
  id: string,
  accountId: string,
  dto: UpdateEmailRuleDto,
  emailRuleRepository: PrismaEmailRuleRepository,
) {
  const current = await findEmailRule(id, accountId, emailRuleRepository);
  assertSafePatterns({
    matchType: dto.matchType ?? current.matchType,
    fromContains: dto.fromContains ?? current.fromContains,
    subjectContains: dto.subjectContains ?? current.subjectContains,
  });
  const wasAuto = current.name === ruleAutoName(current);
  const typed = dto.name?.trim();
  const keepsTyped = typed && !(wasAuto && typed === current.name);
  const followsPath = !keepsTyped && (typed === '' || wasAuto);
  const name = keepsTyped
    ? typed
    : followsPath
      ? ruleAutoName({
          labelPaths: dto.labelPaths ?? current.labelPaths,
          fromContains: dto.fromContains ?? current.fromContains,
          subjectContains: dto.subjectContains ?? current.subjectContains,
          mailKind: dto.mailKind ?? current.mailKind,
        })
      : undefined;
  return emailRuleRepository.update(id, { ...dto, name });
}
