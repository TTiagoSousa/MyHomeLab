import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CALENDAR_MAX_TAGS } from '@myhomelab/shared';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import type { CalendarTag } from '../../../Hooks/Calendar/calendarTypes';
import * as Icon from '../../../Imports/icons';

const TAG_MAX_LENGTH = 40;

interface Calendar_Detail_Tags_Props {
  tags: string[];
  suggestions: CalendarTag[];
  onChange: (tags: string[]) => void;
}

const Calendar_Detail_Tags = ({ tags, suggestions, onChange }: Calendar_Detail_Tags_Props) => {
  const { t } = useTranslation('calendar');
  const [text, setText] = useState('');
  const full = tags.length >= CALENDAR_MAX_TAGS;
  const available = suggestions.filter((suggestion) => !tags.some((tag) => tag.toLowerCase() === suggestion.name.toLowerCase()));

  const add = (raw: string) => {
    const name = raw.trim().slice(0, TAG_MAX_LENGTH);
    setText('');
    if (!name || full || tags.some((tag) => tag.toLowerCase() === name.toLowerCase())) return;
    onChange([...tags, name]);
  };

  return (
    <div className='Todo_Detail_Field'>
      <span>{t('detail.tags')}</span>
      {tags.length > 0 && (
        <div className='Calendar_tags'>
          {tags.map((tag) => (
            <span key={tag} className='Calendar_tag'>
              <span>{tag}</span>
              <button type='button' onClick={() => onChange(tags.filter((item) => item !== tag))} aria-label={t('detail.removeTag', { tag })} title={t('detail.removeTag', { tag })}>
                <Icon.Close />
              </button>
            </span>
          ))}
        </div>
      )}
      <Global_Input
        value={text}
        list='calendar-tag-suggestions'
        maxLength={TAG_MAX_LENGTH}
        disabled={full}
        placeholder={full ? t('detail.tagsFull') : t('detail.tagPlaceholder')}
        ariaLabel={t('detail.tagPlaceholder')}
        onChange={(e) => (e.target.value.includes(',') ? add(e.target.value.replace(/,/g, '')) : setText(e.target.value))}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          add(text);
        }}
      />
      <datalist id='calendar-tag-suggestions'>
        {available.map((suggestion) => (
          <option key={suggestion.name} value={suggestion.name} />
        ))}
      </datalist>
    </div>
  );
};

export default Calendar_Detail_Tags;
