import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import type { BoardState, TaskDetail } from '../../../Hooks/Board/boardTypes';
import { formatDateTime } from './taskFormat';

interface Task_Timer_Props {
  task: TaskDetail;
  states: BoardState[];
  onSet: (at: string, stateId: string) => void;
  onRemove: () => void;
}

const pad = (value: number) => String(value).padStart(2, '0');

const toLocalInput = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;

const defaultMoment = () => {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  date.setHours(9, 0, 0, 0);
  return toLocalInput(date);
};

const Task_Timer = ({ task, states, onSet, onRemove }: Task_Timer_Props) => {
  const { t } = useTranslation('tasks');
  const targets = states.filter((state) => state.id !== task.stateId);
  const [editing, setEditing] = useState(false);
  const [stateId, setStateId] = useState(task.timer?.stateId ?? targets[0]?.id ?? '');
  const [moment, setMoment] = useState(task.timer ? toLocalInput(new Date(task.timer.at)) : defaultMoment());
  const timer = task.timer;
  const targetName = (id: string) => states.find((state) => state.id === id)?.name ?? '—';

  const apply = () => {
    if (!stateId || !moment) return;
    onSet(new Date(moment).toISOString(), stateId);
    setEditing(false);
  };

  return (
    <div className='Task_Property Task_Timer'>
      <span>{t('timer.title')}</span>
      {timer && !editing ? (
        <div className='Task_Timer_Current'>
          <b>{t('timer.goesTo', { column: targetName(timer.stateId), date: formatDateTime(timer.at) })}</b>
          <small>{timer.source === 'column' ? t('timer.fromColumn') : t('timer.by', { who: timer.by === 'user' ? t('assignee.user') : (timer.by ?? '—') })}</small>
          <div className='Task_Timer_Actions'>
            <button type='button' onClick={() => setEditing(true)}>
              {timer.source === 'column' ? t('timer.override') : t('timer.change')}
            </button>
            {timer.source === 'task' && (
              <button type='button' className='danger' onClick={onRemove}>
                {t('timer.remove')}
              </button>
            )}
          </div>
        </div>
      ) : editing ? (
        <div className='Task_Timer_Form'>
          <Global_Dropdown value={stateId} options={targets.map((state) => ({ value: state.id, label: state.name }))} onChange={setStateId} placeholder={t('timer.column')} maxVisibleOptions={10} />
          <Global_Input type='datetime-local' value={moment} onChange={(e) => setMoment(e.target.value)} ariaLabel={t('timer.when')} />
          <div className='Task_Timer_Actions'>
            <button type='button' onClick={() => setEditing(false)}>
              {t('timer.cancel')}
            </button>
            <button type='button' className='primary' disabled={!stateId || !moment} onClick={apply}>
              {t('timer.apply')}
            </button>
          </div>
        </div>
      ) : (
        <div className='Task_Timer_Current'>
          <small>{t('timer.none')}</small>
          <div className='Task_Timer_Actions'>
            <button type='button' onClick={() => setEditing(true)} disabled={!targets.length}>
              {t('timer.add')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Task_Timer;
