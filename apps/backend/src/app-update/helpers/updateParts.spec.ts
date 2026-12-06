import { matchesParts, partsOf, partsWhere } from './updateParts';

describe('partes de uma app num workflow', () => {
  it('sem partes é a própria app; as que não existem caem', () => {
    expect(partsOf([])).toEqual(['app']);
    expect(partsOf(['addons', 'nada'])).toEqual(['addons']);
  });

  it('o HA em si é o Core e o sistema; as apps dele são os add-ons', () => {
    const core = { component: null, componentGroup: null };
    const os = {
      component: 'update.home_assistant_operating_system_update',
      componentGroup: 'system',
    };
    const addon = { component: 'update.mosquitto', componentGroup: 'addons' };
    expect(
      [core, os, addon].map((u) => matchesParts(u, ['app', 'system'])),
    ).toEqual([true, true, false]);
    expect([core, os, addon].map((u) => matchesParts(u, ['addons']))).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('a consulta junta a app e os grupos', () => {
    expect(partsWhere(['app', 'system'])).toEqual({
      OR: [{ component: null }, { componentGroup: { in: ['system'] } }],
    });
  });
});
