import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AgendaKind, HealthSettings } from '../../../../Hooks/Health/healthTypes';
import Global_Input from '../../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../../Components/Inputs/Global_Dropdown/Global_Dropdown';

const GOAL_FIELDS = [
  { key: 'steps', min: 0, max: 100000 },
  { key: 'sleepMin', min: 0, max: 24 },
  { key: 'exerciseMinWeek', min: 0, max: 5000 },
  { key: 'workoutsWeek', min: 0, max: 50 },
  { key: 'weightKg', min: 20, max: 400 },
  { key: 'kcal', min: 0, max: 10000 },
  { key: 'proteinG', min: 0, max: 500 },
] as const;

type GoalField = (typeof GOAL_FIELDS)[number]['key'];

const GOAL_ORDER: GoalField[] = ['steps', 'sleepMin', 'kcal', 'proteinG', 'exerciseMinWeek', 'workoutsWeek', 'weightKg'];

interface Health_Settings_Card_Props {
  settings: HealthSettings;
  calendars: string[];
  saving: boolean;
  onSave: (payload: Partial<HealthSettings>) => Promise<void>;
}

const NO_CALENDAR = '';
const DEFAULT_CALENDAR = 'Saúde';
const REMINDER_OPTIONS = [2880, 1440, 240, 120, 60, 30];
const AGENDA_KINDS: AgendaKind[] = ['DOSE', 'APPOINTMENT', 'FOLLOW_UP', 'VACCINE', 'LENS', 'STOCK'];

const Health_Settings_Card = ({ settings, calendars, saving, onSave }: Health_Settings_Card_Props) => {
  const { t } = useTranslation('health');
  const [calendarName, setCalendarName] = useState(settings.calendarName ?? NO_CALENDAR);
  const [calendarReminders, setCalendarReminders] = useState<number[]>(settings.calendarReminders);
  const [disabled, setDisabled] = useState<string[]>(settings.disabledReminders);
  const [quietStart, setQuietStart] = useState(settings.quietStart ?? '');
  const [quietEnd, setQuietEnd] = useState(settings.quietEnd ?? '');
  const [waterGoal, setWaterGoal] = useState(settings.waterGoalMl ? String(settings.waterGoalMl) : '');
  const [goals, setGoals] = useState<Record<GoalField, string>>(() =>
    Object.fromEntries(
      GOAL_FIELDS.map((field) => {
        const stored = settings.goals?.[field.key];
        return [field.key, stored == null ? '' : String(field.key === 'sleepMin' ? stored / 60 : stored)];
      }),
    ) as Record<GoalField, string>,
  );
  const options = [...new Set([DEFAULT_CALENDAR, ...calendars, ...(settings.calendarName ? [settings.calendarName] : [])])];
  const quietValid = (quietStart === '') === (quietEnd === '');
  const waterMl = Number(waterGoal);
  const waterValid = waterGoal.trim() === '' || (Number.isInteger(waterMl) && waterMl >= 250 && waterMl <= 8000);
  const goalValue = (field: (typeof GOAL_FIELDS)[number]) => {
    const raw = goals[field.key].trim().replace(',', '.');
    if (raw === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= field.min && value <= field.max ? value : undefined;
  };
  const goalsValid = GOAL_FIELDS.every((field) => goalValue(field) !== undefined);
  const valid = quietValid && waterValid && goalsValid;

  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);

  const handleSave = () => {
    if (!valid) return;
    void onSave({
      calendarName: calendarName || null,
      calendarReminders,
      disabledReminders: disabled,
      quietStart: quietStart || null,
      quietEnd: quietEnd || null,
      waterGoalMl: waterGoal.trim() === '' ? null : waterMl,
      goals: Object.fromEntries(
        GOAL_FIELDS.map((field) => {
          const value = goalValue(field) ?? null;
          if (value == null) return [field.key, null];
          return [field.key, field.key === 'sleepMin' ? Math.round(value * 60) : field.key === 'weightKg' ? value : Math.round(value)];
        }),
      ),
    });
  };

  return (
    <section className='Health_card Health_Settings'>
      <div className='Health_Settings_Group'>
        <div className='Health_Settings_Head'>
          <span className='Health_card_title'>{t('settings.calendarTitle')}</span>
          <p className='Health_card_description'>{t('settings.calendarDescription')}</p>
        </div>
        <div className='Health_Form_Field'>
          <label htmlFor='health-calendar'>{t('settings.calendar')}</label>
          <Global_Dropdown
            id='health-calendar'
            value={calendarName}
            onChange={setCalendarName}
            maxVisibleOptions={8}
            options={[
              { value: NO_CALENDAR, label: t('settings.noCalendar') },
              ...options.map((name) => ({
                value: name,
                label: calendars.includes(name) ? name : t('settings.newCalendar', { name }),
              })),
            ]}
          />
        </div>
        {calendarName && (
          <div className='Health_Settings_Chips' role='group' aria-label={t('settings.calendarReminders')}>
            <span>{t('settings.calendarReminders')}</span>
            {REMINDER_OPTIONS.map((minutes) => (
              <button
                key={minutes}
                type='button'
                aria-pressed={calendarReminders.includes(minutes)}
                className={calendarReminders.includes(minutes) ? 'active' : ''}
                onClick={() => setCalendarReminders(toggle(calendarReminders, minutes))}
              >
                {minutes >= 1440
                  ? t('settings.daysBefore', { count: minutes / 1440 })
                  : minutes >= 60
                    ? t('settings.hoursBefore', { count: minutes / 60 })
                    : t('settings.minutesBefore', { count: minutes })}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className='Health_Settings_Group'>
        <div className='Health_Settings_Head'>
          <span className='Health_card_title'>{t('settings.remindersTitle')}</span>
          <p className='Health_card_description'>{t('settings.remindersDescription')}</p>
        </div>
        <div className='Health_Settings_Kinds'>
          {AGENDA_KINDS.map((kind) => (
            <label key={kind} className='Health_Settings_Check'>
              <input type='checkbox' checked={!disabled.includes(kind)} onChange={() => setDisabled(toggle(disabled, kind))} />
              <span>
                {t(`settings.kinds.${kind}`)}
                <small>{t(`settings.kindsHint.${kind}`)}</small>
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className='Health_Settings_Group'>
        <div className='Health_Settings_Head'>
          <span className='Health_card_title'>{t('settings.quietTitle')}</span>
          <p className='Health_card_description'>{t('settings.quietDescription')}</p>
        </div>
        <div className='Health_Settings_Quiet'>
          <div className='Health_Form_Field'>
            <label htmlFor='health-quiet-start'>{t('settings.quietStart')}</label>
            <Global_Input id='health-quiet-start' type='time' value={quietStart} onChange={(e) => setQuietStart(e.target.value)} />
          </div>
          <div className='Health_Form_Field'>
            <label htmlFor='health-quiet-end'>{t('settings.quietEnd')}</label>
            <Global_Input id='health-quiet-end' type='time' value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)} />
          </div>
        </div>
        {!quietValid && <p className='Health_Form_Error'>{t('settings.quietInvalid')}</p>}
      </div>

      <div className='Health_Settings_Group'>
        <div className='Health_Settings_Head'>
          <span className='Health_card_title'>{t('settings.waterTitle')}</span>
          <p className='Health_card_description'>{t('settings.waterDescription')}</p>
        </div>
        <div className='Health_Settings_Quiet'>
          <div className='Health_Form_Field'>
            <label htmlFor='health-water-goal'>{t('settings.waterGoal')}</label>
            <Global_Input
              id='health-water-goal'
              type='number'
              value={waterGoal}
              placeholder={t('settings.waterAuto')}
              onChange={(e) => setWaterGoal(e.target.value)}
            />
          </div>
        </div>
        {!waterValid && <p className='Health_Form_Error'>{t('settings.waterInvalid')}</p>}
      </div>

      <div className='Health_Settings_Group'>
        <div className='Health_Settings_Head'>
          <span className='Health_card_title'>{t('settings.goalsTitle')}</span>
          <p className='Health_card_description'>{t('settings.goalsDescription')}</p>
        </div>
        <div className='Health_Settings_Goals'>
          {GOAL_ORDER.map((key) => (
            <div key={key} className='Health_Settings_Goal'>
              <label htmlFor={`health-goal-${key}`}>{t(`settings.goals.${key}`)}</label>
              <Global_Input
                id={`health-goal-${key}`}
                type='number'
                value={goals[key]}
                placeholder={t('settings.goalNone')}
                onChange={(e) => setGoals({ ...goals, [key]: e.target.value })}
              />
            </div>
          ))}
        </div>
        {!goalsValid && <p className='Health_Form_Error'>{t('settings.goalsInvalid')}</p>}
      </div>

      <div className='Diary_Actions'>
        <button type='button' className='Health_Form_Save' disabled={saving || !valid} onClick={handleSave}>
          {saving ? t('diary.saving') : t('settings.save')}
        </button>
      </div>
    </section>
  );
};

export default Health_Settings_Card;
