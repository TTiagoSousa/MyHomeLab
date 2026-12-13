import { DiagramRefType, StructureInventory } from '../structure.types';
import { normalizeDeviceMac } from './refNodeId';

const MAC = /^[0-9a-f]{2}([:-][0-9a-f]{2}){5}$/i;

/** O `ref` aponta para algo que existe mesmo nesta casa (a IA não inventa servidores). */
export function refExists(
  inventory: StructureInventory,
  ref: { type: DiagramRefType; id: string },
): boolean {
  switch (ref.type) {
    case 'server':
      return inventory.servers.some((server) => server.id === ref.id);
    case 'guest': {
      const [serverId, vmid] = ref.id.split(':');
      return inventory.servers.some(
        (server) =>
          server.id === serverId &&
          (server.error !== undefined ||
            server.guests.some((guest) => String(guest.vmid) === vmid)),
      );
    }
    case 'router':
      return inventory.routers.some((router) => router.id === ref.id);
    case 'app':
      return inventory.apps.some((app) => app.id === ref.id);
    case 'database': {
      const colon = ref.id.indexOf(':');
      const appId = ref.id.slice(0, colon);
      const name = ref.id.slice(colon + 1);
      return (
        colon > 0 &&
        inventory.apps.some(
          (app) => app.id === appId && (app.databases ?? []).includes(name),
        )
      );
    }
    case 'device':
      // Sem a lista de aparelhos de algum router (não foi pedida ao gravar, ou o router
      // não respondeu) não se sabe: um MAC válido fica. Antes, gravar o diagrama pela
      // página (que não lê os aparelhos) apagava-os todos.
      if (inventory.routers.some((router) => router.devices === undefined)) {
        return MAC.test(ref.id);
      }
      return inventory.routers.some((router) =>
        (router.devices ?? []).some(
          (device) =>
            normalizeDeviceMac(device.mac) === normalizeDeviceMac(ref.id),
        ),
      );
  }
}
