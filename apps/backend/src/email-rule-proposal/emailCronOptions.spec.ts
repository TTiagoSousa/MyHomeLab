import { BadRequestException } from '@nestjs/common';
import {
  proposalsSubject,
  ruleProposalsOptions,
  rulesDocOptions,
} from './emailCronOptions';

describe('ruleProposalsOptions', () => {
  it('aceita os dois modos', () => {
    expect(ruleProposalsOptions({ mode: 'auto' })).toEqual({ mode: 'auto' });
    expect(ruleProposalsOptions({ mode: 'approve' })).toEqual({
      mode: 'approve',
    });
  });

  it('sem modo, ou com um que não existe, espera que ele aceite', () => {
    expect(ruleProposalsOptions(null)).toEqual({ mode: 'approve' });
    expect(ruleProposalsOptions({})).toEqual({ mode: 'approve' });
    expect(ruleProposalsOptions({ mode: 'sempre' })).toEqual({
      mode: 'approve',
    });
  });
});

describe('rulesDocOptions', () => {
  it('ao ligar, exige o documento', () => {
    expect(() => rulesDocOptions({}, true)).toThrow(BadRequestException);
    expect(rulesDocOptions({ docId: ' doc-1 ' }, true)).toEqual({
      docId: 'doc-1',
    });
    expect(rulesDocOptions({}, false)).toEqual({ docId: null });
  });
});

it('o assunto do aviso é por conta', () => {
  expect(proposalsSubject('acc-1')).toBe('email-rule-proposals:acc-1');
});
