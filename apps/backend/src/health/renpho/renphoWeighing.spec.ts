import { renphoWeighing } from './renphoWeighing';

describe('renphoWeighing', () => {
  it('converte uma medição completa como a app RENPHO', () => {
    const values = renphoWeighing({
      id: '1',
      timeStamp: 1789800703,
      weight: 92.4,
      bmi: 27.3,
      bodyfat: 27.1,
      subfat: 23.9,
      visfat: 10,
      muscle: 47,
      sinew: 64.03,
      bone: 3.33,
      fatFreeWeight: 67.36,
      bmr: 1808,
      water: 52.6,
      protein: 16.6,
    });
    expect(values).toMatchObject({
      weightKg: 92.4,
      fatMassKg: 25.04,
      musclePct: 69.3,
      muscleKg: 64.03,
      skeletalMusclePct: 47,
      skeletalMuscleKg: 43.43,
      bonePct: 3.6,
      boneKg: 3.33,
      waterKg: 48.6,
      proteinKg: 15.34,
      leanKg: 67.36,
    });
  });

  it('deixa vazios os zeros de uma pesagem só com o peso', () => {
    const values = renphoWeighing({
      id: '2',
      timeStamp: 1789800662,
      weight: 91.95,
      bmi: 27.2,
      bodyfat: 0,
      muscle: 0,
      sinew: 0,
    });
    expect(values.weightKg).toBe(91.95);
    expect(values.bodyFatPct).toBeNull();
    expect(values.musclePct).toBeNull();
    expect(values.fatMassKg).toBeNull();
  });
});
