import { parseMailSearch } from './parseMailSearch';

describe('parseMailSearch', () => {
  it('percebe as palavras, os campos e os filtros que a base sabe fazer', () => {
    expect(
      parseMailSearch(
        'Fatura "água de março" from:edp is:unread has:attachment in:inbox label:Casa/Contas',
      ),
    ).toEqual({
      words: ['fatura', 'água', 'de', 'março'],
      from: ['edp'],
      to: [],
      subject: [],
      folders: ['INBOX'],
      labelNames: ['Casa/Contas'],
      unread: true,
      attachments: true,
    });
  });

  it('manda para o Gmail o que não sabe fazer', () => {
    expect(parseMailSearch('after:2024/01/01')).toBeNull();
    expect(parseMailSearch('a OR b')).toBeNull();
    expect(parseMailSearch('-from:edp')).toBeNull();
    expect(parseMailSearch('larger:5M')).toBeNull();
  });
});
