import { AgentActivityService } from './agent-activity.service';
import type { PrismaAgentLogRepository } from './repositories/prisma/prisma-agent-log-repository';
import type { PrismaAgentRepository } from 'src/agent/repositories/prisma/prisma-agent-repository';

describe('AgentActivityService usage', () => {
  it('keeps the tokens of two parallel runs of the same agent apart', async () => {
    const created: { kind: string; tokensIn: number | null }[] = [];
    const logs = {
      create: jest.fn((entry: { kind: string; tokensIn?: number | null }) => {
        created.push({ kind: entry.kind, tokensIn: entry.tokensIn ?? null });
        return Promise.resolve(entry);
      }),
    } as unknown as PrismaAgentLogRepository;
    const activity = new AgentActivityService(
      logs,
      {} as PrismaAgentRepository,
    );
    let releaseSlow!: () => void;
    const slowGate = new Promise<void>((resolve) => (releaseSlow = resolve));

    const slow = activity.track('u1', 'infra', 'chat', async () => {
      activity.addUsage('u1', 'infra', { input: 1000, output: 10 });
      await slowGate;
      activity.addUsage('u1', 'infra', { input: 1000, output: 10 });
      return 'slow';
    });
    const fast = activity.track('u1', 'infra', 'disparo', async () => {
      activity.addUsage('u1', 'infra', { input: 5, output: 1 });
      await Promise.resolve();
      return 'fast';
    });
    await fast;
    releaseSlow();
    await slow;
    await new Promise((resolve) => setImmediate(resolve));

    const done = created
      .filter((entry) => entry.kind === 'DONE')
      .map((entry) => entry.tokensIn);
    expect(done).toEqual([5, 2000]);
  });
});
