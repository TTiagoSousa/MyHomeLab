import { haUpdates } from './haUpdates';

const state = (entityId: string, attributes: Record<string, unknown> = {}) =>
  ({
    entity_id: entityId,
    state: 'on',
    attributes: { installed_version: '1', latest_version: '2', ...attributes },
    last_changed: '',
  }) as never;

describe('grupos das atualizações do HA', () => {
  it('o HACS vem como "hacs" ou, nos HA novos, como "marketplace"', () => {
    const items = haUpdates(
      [
        state('update.mushroom_update'),
        state('update.card_mod_update'),
        state('update.core', {}),
      ],
      [
        { entity_id: 'update.mushroom_update', platform: 'marketplace' },
        { entity_id: 'update.card_mod_update', platform: 'hacs' },
      ] as never,
    );
    expect(items.map((item) => item.group)).toEqual(['hacs', 'hacs', 'other']);
  });
});
