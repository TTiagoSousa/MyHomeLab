import {
  NextcloudApp,
  NextcloudStoreApp,
  nextcloudAppUpdates,
} from 'src/nextcloud/nextcloud.client';
import { nextcloudUpdateItems } from './nextcloudUpdateItems';

const store = (entries: [string, string][]) =>
  new Map<string, NextcloudStoreApp>(
    entries.map(([id, latest]) => [
      id,
      {
        id,
        name: id,
        latest,
        website: null,
        issueTracker: null,
        releases: [],
      },
    ]),
  );

const installed: NextcloudApp[] = [
  { id: 'calendar', name: 'Calendar', version: '5.0.9' },
  { id: 'tasks', name: 'Tasks', version: '0.16.1' },
  { id: 'deck', name: 'Deck', version: '1.14.0' },
  { id: 'files', name: 'Files', version: '2.2.0' },
];

describe('as atualizações das apps do Nextcloud', () => {
  it('só as apps com versão mais nova na App Store (as que lá não estão ficam de fora)', () => {
    const updates = nextcloudAppUpdates(
      installed,
      store([
        ['calendar', '5.0.10'],
        ['tasks', '0.16.1'],
        ['deck', '1.13.2'],
      ]),
    );
    expect(updates).toEqual([
      {
        id: 'calendar',
        name: 'Calendar',
        installed: '5.0.9',
        latest: '5.0.10',
        releaseUrl: 'https://apps.nextcloud.com/apps/calendar',
        website: null,
      },
    ]);
  });
});

describe('nextcloudUpdateItems', () => {
  const apps = nextcloudAppUpdates(
    installed,
    store([
      ['calendar', '5.1.0'],
      ['tasks', '0.17.0'],
    ]),
  );

  it('o servidor e cada app são entradas à parte', () => {
    const items = nextcloudUpdateItems(
      { installed: '31.0.5', latest: 'v31.0.6' },
      apps,
    );
    expect(items).toEqual([
      {
        group: 'server',
        id: null,
        title: 'Nextcloud',
        installed: '31.0.5',
        latest: '31.0.6',
      },
      {
        group: 'apps',
        id: 'calendar',
        title: 'Calendar',
        installed: '5.0.9',
        latest: '5.1.0',
      },
      {
        group: 'apps',
        id: 'tasks',
        title: 'Tasks',
        installed: '0.16.1',
        latest: '0.17.0',
      },
    ]);
  });

  it('o servidor em dia, mais antigo ou sem versão conhecida não entra', () => {
    for (const latest of ['31.0.5', '30.0.12', null]) {
      expect(nextcloudUpdateItems({ installed: '31.0.5', latest }, [])).toEqual(
        [],
      );
    }
  });

  it('a comparação é por números (31.0.10 é mais nova do que 31.0.9)', () => {
    expect(
      nextcloudUpdateItems({ installed: '31.0.9', latest: '31.0.10' }, []),
    ).toHaveLength(1);
  });

  it('sem o servidor pedido ficam só as apps', () => {
    expect(nextcloudUpdateItems(null, apps).map((item) => item.group)).toEqual([
      'apps',
      'apps',
    ]);
  });
});
