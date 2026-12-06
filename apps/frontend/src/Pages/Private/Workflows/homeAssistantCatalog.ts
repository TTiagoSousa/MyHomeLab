export type Ha_Field =
  | 'domain'
  | 'search'
  | 'entity'
  | 'entities'
  | 'optionalEntity'
  | 'hours'
  | 'period'
  | 'template'
  | 'days'
  | 'service'
  | 'data'
  | 'returnResponse'
  | 'eventType'
  | 'kind'
  | 'configId'
  | 'config'
  | 'which'
  | 'changes'
  | 'device'
  | 'urlPath'
  | 'groups'
  | 'slug'
  | 'backup'
  | 'agent';

export type Ha_Group = 'states' | 'actions' | 'config' | 'registries' | 'system' | 'updates' | 'supervisor' | 'backups';

interface Ha_Operation {
  op: string;
  group: Ha_Group;
  write: boolean;
  fields: Ha_Field[];
  outputs: string[];
}

export const HA_GROUPS: Ha_Group[] = ['states', 'actions', 'config', 'registries', 'updates', 'system', 'supervisor', 'backups'];

export const HA_UPDATE_GROUPS = ['system', 'addons', 'hacs', 'firmware', 'other'] as const;

export const HA_CONFIG_KINDS = ['automation', 'script', 'scene'] as const;

export const HA_PERIODS = ['5minute', 'hour', 'day', 'week', 'month'] as const;

export const HA_REGISTRIES = ['entities', 'devices', 'areas'] as const;

export const HA_OPERATIONS: Ha_Operation[] = [
  { op: 'states.list', group: 'states', write: false, fields: ['domain', 'search'], outputs: ['count', 'entities', 'text'] },
  { op: 'state.get', group: 'states', write: false, fields: ['entity'], outputs: ['state', 'name', 'attributes', 'lastChanged'] },
  { op: 'history.get', group: 'states', write: false, fields: ['entities', 'hours'], outputs: ['count', 'points', 'text'] },
  { op: 'logbook.get', group: 'states', write: false, fields: ['optionalEntity', 'hours'], outputs: ['count', 'entries', 'text'] },
  { op: 'statistics.get', group: 'states', write: false, fields: ['entities', 'hours', 'period'], outputs: ['count', 'statistics', 'text'] },
  { op: 'template.render', group: 'states', write: false, fields: ['template'], outputs: ['text'] },
  { op: 'calendar.events', group: 'states', write: false, fields: ['entity', 'days'], outputs: ['count', 'events', 'text'] },
  { op: 'camera.snapshot', group: 'states', write: false, fields: ['entity'], outputs: ['image', 'bytes', 'contentType'] },
  { op: 'services.list', group: 'actions', write: false, fields: ['domain'], outputs: ['count', 'services', 'text'] },
  { op: 'service.call', group: 'actions', write: true, fields: ['service', 'optionalEntity', 'data', 'returnResponse'], outputs: ['changed', 'response'] },
  { op: 'event.fire', group: 'actions', write: true, fields: ['eventType', 'data'], outputs: ['message'] },
  { op: 'config.get', group: 'config', write: false, fields: ['kind', 'configId'], outputs: ['config', 'text'] },
  { op: 'config.save', group: 'config', write: true, fields: ['kind', 'configId', 'config'], outputs: ['result'] },
  { op: 'config.delete', group: 'config', write: true, fields: ['kind', 'configId'], outputs: ['result'] },
  { op: 'config.check', group: 'config', write: false, fields: [], outputs: ['valid', 'errors'] },
  { op: 'registries.list', group: 'registries', write: false, fields: ['which'], outputs: ['count', 'items', 'text'] },
  { op: 'entity.update', group: 'registries', write: true, fields: ['entity', 'changes'], outputs: ['entity'] },
  { op: 'device.update', group: 'registries', write: true, fields: ['device', 'changes'], outputs: ['device'] },
  { op: 'dashboard.get', group: 'registries', write: false, fields: ['urlPath'], outputs: ['views', 'config', 'text'] },
  { op: 'updates.list', group: 'updates', write: false, fields: ['groups'], outputs: ['count', 'pending', 'updates', 'text'] },
  { op: 'updates.open', group: 'updates', write: true, fields: ['groups'], outputs: ['opened', 'tasks', 'updates'] },
  { op: 'info.get', group: 'system', write: false, fields: [], outputs: ['version', 'name', 'timeZone', 'components', 'text'] },
  { op: 'user.current', group: 'system', write: false, fields: [], outputs: ['name', 'isAdmin', 'isOwner'] },
  { op: 'systemLog.list', group: 'system', write: false, fields: [], outputs: ['count', 'errors', 'entries', 'text'] },
  { op: 'errorLog.get', group: 'system', write: false, fields: [], outputs: ['lines', 'text'] },
  { op: 'addons.list', group: 'supervisor', write: false, fields: [], outputs: ['count', 'addons', 'text'] },
  { op: 'addon.info', group: 'supervisor', write: false, fields: ['slug'], outputs: ['name', 'version', 'latest', 'state', 'updateAvailable', 'text'] },
  { op: 'addon.logs', group: 'supervisor', write: false, fields: ['slug'], outputs: ['text'] },
  { op: 'host.info', group: 'supervisor', write: false, fields: [], outputs: ['hostname', 'os', 'diskTotal', 'diskUsed', 'diskFree', 'text'] },
  { op: 'backups.list', group: 'backups', write: false, fields: [], outputs: ['count', 'latest', 'backups', 'lastAutomatic', 'nextAutomatic', 'text'] },
  { op: 'backupAgents.list', group: 'backups', write: false, fields: [], outputs: ['count', 'agents', 'text'] },
  { op: 'backup.generate', group: 'backups', write: true, fields: [], outputs: ['jobId'] },
  { op: 'backup.delete', group: 'backups', write: true, fields: ['backup'], outputs: ['deleted', 'errors'] },
  { op: 'backup.restore', group: 'backups', write: true, fields: ['backup', 'agent'], outputs: ['started', 'backupId'] },
];

export const haOperation = (op: unknown) => HA_OPERATIONS.find((item) => item.op === op) ?? HA_OPERATIONS[0];

export const HA_REQUIRED: Partial<Record<Ha_Field, string>> = {
  entity: 'entityId',
  entities: 'entityId',
  template: 'template',
  service: 'service',
  eventType: 'eventType',
  configId: 'configId',
  device: 'deviceId',
  slug: 'slug',
  backup: 'backupId',
  agent: 'agentId',
};
