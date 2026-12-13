import { StructureInventory } from '../structure.types';
import { refExists } from './refExists';

const inventory: StructureInventory = {
  house: { id: 'h1', name: 'Casa', address: null },
  rooms: [],
  servers: [],
  routers: [],
  apps: [
    {
      id: 'a1',
      name: 'ClickHouse',
      provider: 'CLICKHOUSE',
      host: 'https://clickhouse.example.com',
      serverId: null,
      vmid: null,
      databases: ['analytics', 'logs:2026'],
    },
  ],
};

describe('refExists · bases de dados', () => {
  it('só as bases que o ping às bases conhece, da app certa', () => {
    expect(refExists(inventory, { type: 'database', id: 'a1:analytics' })).toBe(
      true,
    );
    expect(refExists(inventory, { type: 'database', id: 'a1:logs:2026' })).toBe(
      true,
    );
    expect(refExists(inventory, { type: 'database', id: 'a1:outra' })).toBe(
      false,
    );
    expect(refExists(inventory, { type: 'database', id: 'a2:analytics' })).toBe(
      false,
    );
    expect(refExists(inventory, { type: 'database', id: 'analytics' })).toBe(
      false,
    );
  });
});
