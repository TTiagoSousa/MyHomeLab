import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import type { BoardState } from '../../../Hooks/Board/boardTypes';

interface Column_Timer_Props {
  state: BoardState;
  states: BoardState[];
  onSave: (payload: { timerStateId?: string | null; timerDays?: number | null }) => void;
}

const Column_Timer = ({ state, states, onSave }: Column_Timer_Props) => {
  const { t } = useTranslation('tasks');
  const targets = states.filter((item) => item.id !== state.id);
  const mode = state.timerDays ? 'days' : 'dueDate';
  const [days, setDays] = useState(String(state.timerDays ?? 7));

  return (
    <div className='Project_Settings_Timer'>
      <span className='Project_Settings_Timer_Label'>{t('settings.timer.label')}</span>
      <div className='Project_Settings_Group'>
        <Global_Dropdown
          value={state.timerStateId ?? ''}
          options={[{ value: '', label: t('settings.timer.none') }, ...targets.map((item) => ({ value: item.id, label: t('settings.timer.to', { column: item.name }) }))]}
          onChange={(value) => onSave({ timerStateId: value || null })}
          maxVisibleOptions={10}
        />
      </div>
      {state.timerStateId && (
        <>
          <div className='Project_Settings_Group'>
            <Global_Dropdown
              value={mode}
              options={[
                { value: 'dueDate', label: t('settings.timer.dueDate') },
                { value: 'days', label: t('settings.timer.afterDays') },
              ]}
              onChange={(value) => onSave({ timerDays: value === 'days' ? 7 : null })}
            />
          </div>
          {mode === 'days' && (
            <Global_Input
              type='number'
              min='1'
              max='365'
              value={days}
              ariaLabel={t('settings.timer.days')}
              onChange={(e) => setDays(e.target.value)}
              onBlur={() => {
                const value = Number(days);
                if (value >= 1 && value <= 365 && value !== state.timerDays) onSave({ timerDays: value });
              }}
            />
          )}
        </>
      )}
    </div>
  );
};

export default Column_Timer;
