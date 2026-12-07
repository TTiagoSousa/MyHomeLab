import { AppUpdate } from 'src/generated/prisma/client/client';

/** As duas atualizações do host: a versão do Proxmox VE e os pacotes do sistema. */
export const HOST_UPDATE_KINDS = ['version', 'packages'] as const;
export type HostUpdateKind = (typeof HOST_UPDATE_KINDS)[number];

/** De que tipo é uma atualização do host (sem `hostPackages` é a versão do Proxmox VE). */
export const hostUpdateKind = (
  update: Pick<AppUpdate, 'hostPackages'>,
): HostUpdateKind => (update.hostPackages === null ? 'version' : 'packages');
