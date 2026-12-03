import { EmailRuleWithLabelPaths } from '../repositories/email-rule-repository';
import { emailRulesContent, RULES_DOC_TITLE } from './emailRulesDoc';

const rule = (name: string, extra: Partial<EmailRuleWithLabelPaths> = {}) =>
  ({
    name,
    isActive: true,
    matchType: 'CONTAINS',
    fromContains: [],
    subjectContains: [],
    keywords: [],
    excludeKeywords: [],
    hasAttachment: null,
    mailKind: 'ANY',
    conditionLogic: 'ALL',
    labelPaths: [],
    markAsRead: true,
    ...extra,
  }) as unknown as EmailRuleWithLabelPaths;

describe('emailRulesContent', () => {
  it('escreve as regras por ordem alfabética, com o lugar em que correm', () => {
    const content = emailRulesContent(
      RULES_DOC_TITLE,
      'eu@example.org',
      [rule('Newsletters'), rule('Bancos'), rule('alertas')],
      new Date('2026-12-03T10:00:00Z'),
    );
    const names = [...content.matchAll(/^### (.+)$/gm)].map(
      (match) => match[1],
    );
    expect(names).toEqual(['alertas', 'Bancos', 'Newsletters']);
    expect(content).toContain('### Bancos\n- **Corre em:** 2.º lugar');
    expect(content).toContain('### Newsletters\n- **Corre em:** 1.º lugar');
    expect(content).toContain('**eu@example.org**');
  });

  it('sem regras, diz que não há', () => {
    expect(
      emailRulesContent(RULES_DOC_TITLE, 'eu@example.org', [], new Date()),
    ).toContain('Sem regras.');
  });
});
