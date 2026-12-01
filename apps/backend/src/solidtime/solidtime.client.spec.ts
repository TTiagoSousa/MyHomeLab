import { registerGuestReader } from 'src/server-connection/helpers/guestReader';
import { parseSolidtimeVersion, solidtimeVersion } from './solidtime.client';

describe('solidtime version', () => {
  it('reads APP_VERSION from the container .env or the image label', () => {
    expect(parseSolidtimeVersion('APP_VERSION=0.23.0\n')).toBe('0.23.0');
    expect(parseSolidtimeVersion('APP_VERSION="v0.22.1"')).toBe('0.22.1');
    expect(parseSolidtimeVersion('APP_VERSION=0.0.0')).toBeNull();
    expect(parseSolidtimeVersion('APP_VERSION=<no value>')).toBeNull();
    expect(parseSolidtimeVersion('APP_VERSION=main')).toBeNull();
  });

  it('needs to know where it runs', async () => {
    await expect(
      solidtimeVersion({ serverConnectionId: null, guestVmid: null }),
    ).rejects.toThrow('diz onde corre');
  });

  it('reads the version inside the CT', async () => {
    const reader = jest.fn().mockResolvedValue('APP_VERSION=0.23.0\n');
    registerGuestReader(reader);
    await expect(
      solidtimeVersion({ serverConnectionId: 'srv', guestVmid: 105 }),
    ).resolves.toBe('0.23.0');
    expect(reader).toHaveBeenCalledWith(
      'srv',
      105,
      expect.stringContaining('docker ps'),
    );
  });
});
