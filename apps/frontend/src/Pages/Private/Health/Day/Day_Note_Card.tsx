import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { HealthDay } from '../../../../Hooks/Health/dayTypes';

interface Day_Note_Card_Props {
  note: HealthDay['note'];
  mood: HealthDay['mood'];
  saving: boolean;
  onSave: (text: string) => Promise<string | null>;
}

const Day_Note_Card = ({ note, mood, saving, onSave }: Day_Note_Card_Props) => {
  const { t } = useTranslation('health');
  const navigate = useNavigate();
  const [text, setText] = useState(note?.text ?? '');
  const changed = text.trim() !== (note?.text ?? '').trim();

  return (
    <section className='Health_card Day_Note'>
      <span className='Health_card_title'>{t('day.note.title')}</span>
      <textarea
        className='Diary_Text'
        rows={4}
        maxLength={4000}
        value={text}
        placeholder={t('day.note.placeholder')}
        aria-label={t('day.note.title')}
        onChange={(e) => setText(e.target.value)}
      />
      {mood ? (
        <button type='button' className='Day_Mood' onClick={() => navigate('/MyHomeLab/Health/Mood')}>
          <span>{t('day.note.mood', { mood: mood.mood, energy: mood.energy, motivation: mood.motivation })}</span>
          {mood.note && <small>{mood.note}</small>}
        </button>
      ) : (
        <button type='button' className='Health_see_all' onClick={() => navigate('/MyHomeLab/Health/Mood')}>
          {t('day.note.addMood')}
        </button>
      )}
      <div className='Diary_Actions'>
        <button type='button' className='Health_Form_Save' disabled={saving || !changed} onClick={() => void onSave(text)}>
          {saving ? t('diary.saving') : t('day.note.save')}
        </button>
      </div>
    </section>
  );
};

export default Day_Note_Card;
