import { DriveFile, getDriveFile } from '../drive.client';

/** Até onde se sobe nas pastas para montar o caminho. */
const MAX_DEPTH = 12;

export interface DriveCrumb {
  id: string;
  name: string;
  /** 'root' = O meu disco, 'shared' = Partilhados comigo (o nome traduz-se no site). */
  kind?: 'root' | 'shared';
}

/**
 * O caminho de uma pasta, da raiz até ela. Quando a cadeia não chega ao «O meu disco»
 * (uma pasta partilhada, cujos pais a conta não vê), começa em «Partilhados comigo».
 */
export async function driveBreadcrumb(
  token: string,
  folderId: string,
  rootId: string,
): Promise<DriveCrumb[]> {
  const root: DriveCrumb = { id: 'root', name: '', kind: 'root' };
  if (folderId === 'root' || folderId === rootId) return [root];
  const chain: DriveCrumb[] = [];
  let current: string | undefined = folderId;
  for (let depth = 0; current && depth < MAX_DEPTH; depth++) {
    if (current === rootId) return [root, ...chain];
    const file: DriveFile | null = await getDriveFile(token, current).catch(
      () => null,
    );
    if (!file) break;
    chain.unshift({ id: file.id, name: file.name });
    current = file.parents?.[0];
  }
  return [{ id: 'shared', name: '', kind: 'shared' }, ...chain];
}
