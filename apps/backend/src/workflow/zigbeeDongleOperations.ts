/**
 * As operações do nó "SONOFF Dongle": só leituras (o dongle nunca se muda a partir daqui).
 * Não há instalação de firmware: as versões novas só se veem.
 */
export const ZIGBEE_DONGLE_OPERATIONS = {
  'status.get': { label: 'Estado', write: false },
  'updates.list': { label: 'Ver versões novas', write: false },
} as const;

export type ZigbeeDongleOperation = keyof typeof ZIGBEE_DONGLE_OPERATIONS;

export const zigbeeDongleOperation = (operation: unknown) =>
  ZIGBEE_DONGLE_OPERATIONS[operation as ZigbeeDongleOperation] as
    (typeof ZIGBEE_DONGLE_OPERATIONS)[ZigbeeDongleOperation] | undefined;
