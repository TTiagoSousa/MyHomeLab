import { DiagramRefType, StructureInventory } from '../structure.types';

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
    case 'device':
      return inventory.routers.some((router) =>
        (router.devices ?? []).some(
          (device) => device.mac.toLowerCase() === ref.id.toLowerCase(),
        ),
      );
  }
}
