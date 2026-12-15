import { latestPbsBackups } from './latestPbsBackups';

const time = (iso: string) => new Date(iso).getTime() / 1000;

describe('latestPbsBackups', () => {
  it('fica com o backup mais recente de cada CT/VM em todos os datastores e namespaces', async () => {
    const client = {
      datastoreUsage: () =>
        Promise.resolve([{ store: 'local' }, { store: 'offsite' }]),
      namespaces: (store: string) =>
        Promise.resolve(store === 'local' ? [{ ns: '' }, { ns: 'pve' }] : []),
      snapshots: (store: string, ns: string) =>
        store === 'local' && !ns
          ? Promise.resolve([
              {
                'backup-type': 'ct',
                'backup-id': '105',
                'backup-time': time('2026-12-12T02:00:00Z'),
              },
            ])
          : store === 'local'
            ? Promise.resolve([
                {
                  'backup-type': 'ct',
                  'backup-id': '105',
                  'backup-time': time('2026-12-13T02:00:00Z'),
                  verification: { state: 'ok' },
                },
              ])
            : Promise.reject(new Error('sem acesso')),
    } as unknown as Parameters<typeof latestPbsBackups>[0];

    const { items, errors } = await latestPbsBackups(
      client,
      new Date('2026-12-14T02:00:00Z'),
    );

    expect(items).toEqual([
      expect.objectContaining({
        type: 'ct',
        id: '105',
        store: 'local/pve',
        ageHours: 24,
        verified: 'ok',
        backups: 2,
      }),
    ]);
    expect(errors).toEqual(['offsite: sem acesso']);
  });
});
