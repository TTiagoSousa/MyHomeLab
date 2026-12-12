import axios from 'axios';
import { createProxmoxClient } from './proxmox.client';

jest.mock('axios', () => {
  const actual = jest.requireActual<typeof import('axios')>('axios');
  return {
    ...actual,
    __esModule: true,
    default: { ...actual, create: jest.fn() },
  };
});

const networkError = () =>
  Object.assign(new Error('ECONNRESET'), { isAxiosError: true });

describe('createProxmoxClient().waitTask', () => {
  const request = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    request.mockReset();
    (axios.create as jest.Mock).mockReturnValue({ request });
  });

  afterEach(() => jest.useRealTimers());

  const client = () =>
    createProxmoxClient({
      name: 'pve',
      host: '192.0.2.10',
      port: 8006,
      tokenId: 'root@pam!test',
      tokenSecret: 'secret',
      verifyTls: false,
    });

  async function run(promise: Promise<string>) {
    let settled = false;
    let result: string | Error = '';
    promise.then(
      (value) => ((settled = true), (result = value)),
      (error: Error) => ((settled = true), (result = error)),
    );
    while (!settled) await jest.advanceTimersByTimeAsync(2_000);
    return result;
  }

  it('aguenta falhas de rede momentâneas e devolve o estado final', async () => {
    request
      .mockRejectedValueOnce(networkError())
      .mockRejectedValueOnce(networkError())
      .mockResolvedValueOnce({ data: { data: { status: 'running' } } })
      .mockResolvedValueOnce({
        data: { data: { status: 'stopped', exitstatus: 'OK' } },
      });
    await expect(run(client().waitTask('pve', 'UPID:1'))).resolves.toBe('OK');
  });

  it('desiste depois de cinco erros seguidos', async () => {
    request.mockRejectedValue(networkError());
    const result = await run(client().waitTask('pve', 'UPID:1'));
    expect(result).toBeInstanceOf(Error);
    expect(request).toHaveBeenCalledTimes(5);
  });
});
