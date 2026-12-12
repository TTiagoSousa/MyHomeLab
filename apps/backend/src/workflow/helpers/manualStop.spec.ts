import { manualStop } from './manualStop';

const task = (type: string, starttime: number, user = 'root@pam') => ({
  type,
  upid: `UPID:${starttime}`,
  user,
  starttime,
});

describe('manualStop', () => {
  it('desligado por uma pessoa no Proxmox → manual', () => {
    const result = manualStop('stopped', [
      task('vzstart', 100),
      task('vzshutdown', 200),
    ]);
    expect(result).toMatchObject({
      manual: true,
      user: 'root@pam',
      type: 'vzshutdown',
    });
  });

  it('ligado, caiu ou parado por um token → não é manual', () => {
    expect(manualStop('running', [task('vzshutdown', 200)]).manual).toBe(false);
    expect(
      manualStop('stopped', [task('vzshutdown', 100), task('vzstart', 200)])
        .manual,
    ).toBe(false);
    expect(manualStop('stopped', [task('vzdump', 300)]).manual).toBe(false);
    expect(
      manualStop('stopped', [task('qmstop', 200, 'root@pam!myhomelab')]).manual,
    ).toBe(false);
    expect(
      manualStop('stopped', [{ ...task('vzstop', 200), tokenid: 'myhomelab' }])
        .manual,
    ).toBe(false);
  });
});
