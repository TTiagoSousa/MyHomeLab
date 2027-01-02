import { waterGoal } from './waterGoal';

describe('waterGoal', () => {
  it('usa a meta escolhida antes do peso', () => {
    expect(waterGoal(2500, 80)).toEqual({ ml: 2500, source: 'CHOSEN' });
  });

  it('calcula pelo peso, arredondado a 50 ml', () => {
    expect(waterGoal(null, 72)).toEqual({ ml: 2400, source: 'WEIGHT' });
  });

  it('fica nos 2 l sem meta nem peso', () => {
    expect(waterGoal(null, null)).toEqual({ ml: 2000, source: 'DEFAULT' });
  });
});
