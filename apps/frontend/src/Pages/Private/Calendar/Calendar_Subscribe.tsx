import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CALENDAR_SUBSCRIPTION_PRESETS } from '@myhomelab/shared';
import type { CalendarItem } from '../../../Hooks/Calendar/calendarTypes';
import * as Icon from '../../../Imports/icons';

const URL_PATTERN = /^(https?|webcal):\/\/\S+$/i;

interface Calendar_Subscribe_Props {
  subscriptions: CalendarItem[];
  saving: boolean;
  onSubscribe: (name: string, url: string) => Promise<boolean>;
}

const Calendar_Subscribe = ({ subscriptions, saving, onSubscribe }: Calendar_Subscribe_Props) => {
  const { t } = useTranslation('calendar');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const presets = CALENDAR_SUBSCRIPTION_PRESETS.filter((preset) => !subscriptions.some((calendar) => calendar.sourceUrl === preset.url));
  const valid = Boolean(name.trim()) && URL_PATTERN.test(url.trim());

  const subscribe = async () => {
    if (!valid || saving) return;
    if (await onSubscribe(name.trim(), url.trim())) {
      setName('');
      setUrl('');
      setOpen(false);
    }
  };

  if (!open) {
    return (
      <button type='button' className='Todos_sidebar_add' onClick={() => setOpen(true)}>
        <Icon.Plus />
        <span>{t('subscriptions.new')}</span>
      </button>
    );
  }

  return (
    <div className='Todos_sidebar_new Calendar_subscribe'>
      <input
        autoFocus
        value={name}
        maxLength={60}
        placeholder={t('subscriptions.name')}
        aria-label={t('subscriptions.name')}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      />
      <input
        type='url'
        value={url}
        maxLength={2000}
        placeholder={t('subscriptions.url')}
        aria-label={t('subscriptions.url')}
        onChange={(e) => setUrl(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void subscribe();
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      <div className='Calendar_actions_row'>
        <button type='button' onClick={() => setOpen(false)} disabled={saving}>
          {t('cancel')}
        </button>
        <button type='button' className='primary' onClick={() => void subscribe()} disabled={saving || !valid}>
          {t('subscriptions.add')}
        </button>
      </div>
      {presets.map((preset) => (
        <button key={preset.key} type='button' className='Calendar_preset' onClick={() => void onSubscribe(t(`subscriptions.presets.${preset.key}`), preset.url)} disabled={saving}>
          <Icon.Calendar />
          <span>{t(`subscriptions.presets.${preset.key}`)}</span>
        </button>
      ))}
    </div>
  );
};

export default Calendar_Subscribe;
