import * as client from '../drive.client';
import { browseDriveFolder } from './browseDriveFolder';

jest.mock('../drive.client', () => ({
  ...jest.requireActual<object>('../drive.client'),
  getDriveFile: jest.fn(),
  listDriveFolder: jest.fn(),
}));

const FOLDER = 'application/vnd.google-apps.folder';
const files: Record<string, { name: string; parents?: string[] }> = {
  root: { name: 'My Drive' },
  myRoot: { name: 'My Drive' },
  company: { name: 'Empresa', parents: ['myRoot'] },
  daily: { name: 'Diário', parents: ['company'] },
  sharedFolder: { name: 'Do colega', parents: ['hidden'] },
};

describe('browseDriveFolder', () => {
  beforeEach(() => {
    (client.getDriveFile as jest.Mock).mockImplementation(
      (_token: string, id: string) => {
        const file = files[id];
        if (!file) return Promise.reject(new Error('404'));
        return Promise.resolve({
          id: id === 'root' ? 'myRoot' : id,
          mimeType: FOLDER,
          ...file,
        });
      },
    );
    (client.listDriveFolder as jest.Mock).mockResolvedValue({
      files: [
        { id: 'f1', name: 'b.xlsx', mimeType: 'x' },
        { id: 'f2', name: 'a', mimeType: FOLDER },
      ],
      nextPageToken: 'next',
    });
  });

  it('lists a folder with its path from My Drive', async () => {
    const page = await browseDriveFolder('t', 'daily');
    expect(page.breadcrumb).toEqual([
      { id: 'root', name: '', kind: 'root' },
      { id: 'company', name: 'Empresa' },
      { id: 'daily', name: 'Diário' },
    ]);
    expect(page.items.map((item) => [item.id, item.isFolder])).toEqual([
      ['f1', false],
      ['f2', true],
    ]);
    expect(page.nextPageToken).toBe('next');
  });

  it('starts a folder outside My Drive at "shared with me"', async () => {
    const page = await browseDriveFolder('t', 'sharedFolder');
    expect(page.breadcrumb.map((crumb) => crumb.kind ?? crumb.id)).toEqual([
      'shared',
      'sharedFolder',
    ]);
  });

  it('sorts the shared items itself, folders first', async () => {
    const page = await browseDriveFolder('t', 'shared');
    expect(page.items.map((item) => item.id)).toEqual(['f2', 'f1']);
    expect(page.breadcrumb).toEqual([
      { id: 'shared', name: '', kind: 'shared' },
    ]);
  });

  it('skips the path on the next pages', async () => {
    const page = await browseDriveFolder('t', 'daily', 'next');
    expect(page.breadcrumb).toEqual([]);
    expect(client.listDriveFolder).toHaveBeenLastCalledWith(
      't',
      'daily',
      'next',
    );
  });
});
