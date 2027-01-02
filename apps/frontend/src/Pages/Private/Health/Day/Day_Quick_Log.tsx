import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { DayDiaryPayload } from '../../../../Hooks/Health/dayTypes';
import Diary_Form_Card from '../Diary/Diary_Form_Card';

interface Day_Quick_Log_Props {
  busy: string | null;
  onWater: (ml: number) => void;
  onDiary: (payload: DayDiaryPayload) => Promise<string | null>;
}

const WATER = [250, 500];

const Day_Quick_Log = ({ busy, onWater, onDiary }: Day_Quick_Log_Props) => {
  const { t } = useTranslation('health');
  const navigate = useNavigate();
  const [diaryOpen, setDiaryOpen] = useState(false);
  const links = [
    { key: 'coffee', path: '/MyHomeLab/Health/Intakes' },
    { key: 'meal', path: '/MyHomeLab/Health/Nutrition' },
    { key: 'mood', path: '/MyHomeLab/Health/Mood' },
    { key: 'weight', path: '/MyHomeLab/Health/Weight' },
  ];

  return (
    <>
      <div className='Day_Quick' role='group' aria-label={t('day.quick.label')}>
        {WATER.map((ml) => (
          <button key={ml} type='button' className='water' disabled={busy === `water|${ml}`} onClick={() => onWater(ml)}>
            {t('day.quick.water', { ml })}
          </button>
        ))}
        <button type='button' className={diaryOpen ? 'active' : ''} aria-expanded={diaryOpen} onClick={() => setDiaryOpen(!diaryOpen)}>
          {t('day.quick.diary')}
        </button>
        {links.map((link) => (
          <button key={link.key} type='button' onClick={() => navigate(link.path)}>
            {t(`day.quick.${link.key}`)}
          </button>
        ))}
      </div>

      {diaryOpen && (
        <Diary_Form_Card
          editing={null}
          saving={busy === 'diary'}
          onSave={async (payload) => {
            const failure = await onDiary(payload);
            if (!failure) setDiaryOpen(false);
            return failure;
          }}
          onCancel={() => setDiaryOpen(false)}
        />
      )}
    </>
  );
};

export default Day_Quick_Log;
