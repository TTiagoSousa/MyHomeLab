import {
  buildGmailQuery,
  loadLabelCache,
  resolveLabelIds,
} from './gmail-api.client';

const rule = (overrides: Record<string, unknown>) =>
  ({
    fromContains: [],
    subjectContains: [],
    keywords: [],
    excludeKeywords: [],
    matchType: 'CONTAINS',
    conditionLogic: 'ALL',
    hasAttachment: null,
    ...overrides,
  }) as never;

describe('buildGmailQuery', () => {
  it('searches the sender and subject in the Gmail query for CONTAINS', () => {
    expect(
      buildGmailQuery(
        rule({ fromContains: ['amazon.com'], subjectContains: ['Encomenda'] }),
        'INBOX',
      ),
    ).toBe('from:amazon.com subject:Encomenda in:inbox');
  });

  it('keeps a regex out of the Gmail query (it is tested email by email)', () => {
    const query = buildGmailQuery(
      rule({
        matchType: 'REGEX',
        fromContains: ['^.*@amazon\\.com$'],
        subjectContains: ['^Encomenda \\d+'],
      }),
      'INBOX',
    );
    expect(query).toBe('in:inbox');
    expect(query).not.toContain('amazon');
  });

  it('still narrows a REGEX rule by its keywords and attachment', () => {
    expect(
      buildGmailQuery(
        rule({
          matchType: 'REGEX',
          fromContains: ['@amazon\\.com$'],
          keywords: ['fatura'],
          hasAttachment: true,
        }),
        'INBOX',
      ),
    ).toBe('fatura has:attachment in:inbox');
  });
});

describe('resolveLabelIds e as maiúsculas', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  const response = (body: unknown) =>
    ({ ok: true, status: 200, json: () => Promise.resolve(body) }) as Response;

  it('muda o nome da label que só difere nas maiúsculas e usa a mesma', async () => {
    const calls: { url: string; method: string; body?: string }[] = [];
    global.fetch = jest.fn((url: string, init?: RequestInit) => {
      calls.push({
        url,
        method: init?.method ?? 'GET',
        body: init?.body as string | undefined,
      });
      if (url.endsWith('/labels') && !init?.method) {
        return Promise.resolve(
          response({
            labels: [
              { id: 'L1', name: 'Bancos' },
              { id: 'L2', name: 'Bancos/Klarna' },
              { id: 'L3', name: 'Bancos/klarna/Reembolso' },
            ],
          }),
        );
      }
      return Promise.resolve(response({}));
    });

    const cache = await loadLabelCache('token');
    const ids = await resolveLabelIds(
      'token',
      'Bancos/Klarna/Reembolso',
      'ALL_LEVELS',
      cache,
    );

    expect(ids).toEqual(['L1', 'L2', 'L3']);
    const renames = calls.filter((call) => call.method === 'PATCH');
    expect(renames).toHaveLength(1);
    expect(renames[0].url).toContain('/labels/L3');
    expect(JSON.parse(renames[0].body!)).toEqual({
      name: 'Bancos/Klarna/Reembolso',
    });

    await resolveLabelIds(
      'token',
      'Bancos/Klarna/Reembolso',
      'ALL_LEVELS',
      cache,
    );
    expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
  });
});
