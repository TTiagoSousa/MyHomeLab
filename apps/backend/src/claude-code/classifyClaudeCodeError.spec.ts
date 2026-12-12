import { classifyClaudeCodeError } from './classifyClaudeCodeError';

describe('classifyClaudeCodeError', () => {
  it('recognises the CLI and API login failures', () => {
    expect(classifyClaudeCodeError('Not logged in · Please run /login')).toBe(
      'NOT_LOGGED_IN',
    );
    expect(classifyClaudeCodeError('Invalid API key · Please run /login')).toBe(
      'NOT_LOGGED_IN',
    );
    expect(
      classifyClaudeCodeError(
        'OAuth token has expired. Please obtain a new token.',
      ),
    ).toBe('NOT_LOGGED_IN');
    expect(
      classifyClaudeCodeError(
        'API Error: 401 {"type":"error","error":{"type":"authentication_error"}}',
      ),
    ).toBe('NOT_LOGGED_IN');
  });

  it('does not take a reply that mentions OAuth for a login failure', () => {
    expect(
      classifyClaudeCodeError(
        'A ferramenta do Gmail falhou: o OAuth da conta Google precisa de nova authentication.',
      ),
    ).toBe('FAILED');
  });

  it('keeps the limit and lost session cases', () => {
    expect(classifyClaudeCodeError('Claude usage limit reached')).toBe('LIMIT');
    expect(
      classifyClaudeCodeError('No conversation found with session ID: x'),
    ).toBe('SESSION_LOST');
  });
});
