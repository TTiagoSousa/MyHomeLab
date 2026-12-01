import {
  FOLDER,
  SHARED_WITH_ME,
  getDriveFile,
  listDriveFolder,
} from '../drive.client';
import { DriveCrumb, driveBreadcrumb } from './driveBreadcrumb';

export interface DriveBrowseItem {
  id: string;
  name: string;
  mimeType: string;
  isFolder: boolean;
  webViewLink?: string;
}

export interface DriveFolderPage {
  folderId: string;
  breadcrumb: DriveCrumb[];
  items: DriveBrowseItem[];
  /** Há mais nesta pasta: pede-se outra vez com este token. */
  nextPageToken: string | null;
}

/**
 * Uma página do explorador do Drive: o que está na pasta (pastas primeiro) e o caminho
 * até ela. 'root' é o «O meu disco» e 'shared' os «Partilhados comigo». Com pageToken
 * só vem a página seguinte (o caminho já o site tem).
 */
export async function browseDriveFolder(
  token: string,
  folderId = 'root',
  pageToken?: string,
): Promise<DriveFolderPage> {
  const listing = await listDriveFolder(token, folderId, pageToken);
  const items = listing.files.map((file) => ({
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    isFolder: file.mimeType === FOLDER,
    webViewLink: file.webViewLink,
  }));
  if (folderId === SHARED_WITH_ME) {
    items.sort(
      (a, b) =>
        Number(b.isFolder) - Number(a.isFolder) || a.name.localeCompare(b.name),
    );
  }
  let breadcrumb: DriveCrumb[] = [];
  if (!pageToken) {
    if (folderId === SHARED_WITH_ME) {
      breadcrumb = [{ id: SHARED_WITH_ME, name: '', kind: 'shared' }];
    } else {
      const root = await getDriveFile(token, 'root');
      breadcrumb = await driveBreadcrumb(token, folderId, root.id);
    }
  }
  return {
    folderId,
    breadcrumb,
    items,
    nextPageToken: listing.nextPageToken ?? null,
  };
}
