import { proposalsSubject, ruleProposalsOptions } from './emailCronOptions';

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

it('o assunto do aviso é por conta', () => {
  expect(proposalsSubject('acc-1')).toBe('email-rule-proposals:acc-1');
});
