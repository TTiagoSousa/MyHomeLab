import {
  logIntake,
  logWater,
  logWeight,
  removeIntake,
  removeMood,
  removeWater,
  removeWeight,
  saveMood,
  type MoodValues,
  type QuickShortcut,
} from '../../api/shortcuts';
import { timeZoneOffset } from '../../utils/days';

export interface ShortcutInput {
  weightKg?: number;
  mood?: MoodValues;
}

export type Undo = () => Promise<unknown>;

export const logShortcut = async (
  shortcut: QuickShortcut,
  day: string,
  input: ShortcutInput,
  previousMood: MoodValues | null,
): Promise<Undo> => {
  const now = new Date();
  const when = { at: now.toISOString(), timeZone: timeZoneOffset(now) };
  switch (shortcut.kind) {
    case 'INTAKE': {
      const { id } = await logIntake(when, shortcut.config);
      return () => removeIntake(id);
    }
    case 'WATER': {
      const { id } = await logWater(when, shortcut.config.ml ?? 250);
      return () => removeWater(id);
    }
    case 'WEIGHT': {
      const { id } = await logWeight(when, input.weightKg ?? 0);
      return () => removeWeight(id);
    }
    case 'MOOD': {
      await saveMood(day, { ...(input.mood ?? { mood: 3, energy: 3, motivation: 3 }), note: previousMood?.note ?? null });
      return () => (previousMood ? saveMood(day, previousMood) : removeMood(day));
    }
  }
};
