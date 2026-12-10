import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import {
  dropSession,
  readSession,
  sessionDir,
  writeSession,
} from './chatSessions';

const ID = '3f0c8a52-7d1e-4b8a-9c11-2a6f0e9b1c44';

describe('chatSessions', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'mhl-sessions-'));
    process.env.CHAT_SESSIONS_DIR = dir;
  });
  afterEach(async () => {
    delete process.env.CHAT_SESSIONS_DIR;
    await rm(dir, { recursive: true, force: true });
  });

  it('guarda e junta o que muda', async () => {
    expect(await readSession(ID)).toEqual({});
    await writeSession(ID, { sessionId: 'abc' });
    await writeSession(ID, { mode: 'auto' });
    expect(await readSession(ID)).toEqual({ sessionId: 'abc', mode: 'auto' });
    await dropSession(ID);
    expect(await readSession(ID)).toEqual({});
  });

  it('recusa um id que não é de conversa (nada de caminhos)', () => {
    expect(() => sessionDir('../../etc')).toThrow();
  });
});
