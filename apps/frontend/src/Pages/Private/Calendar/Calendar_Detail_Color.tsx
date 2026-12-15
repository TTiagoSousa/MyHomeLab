import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { CALENDAR_EVENT_COLORS, type CalendarEventColor } from '@myhomelab/shared';

interface Calendar_Detail_Color_Props {
  color: CalendarEventColor | null;
  calendarColor: string;
  onChange: (color: CalendarEventColor | null) => void;
}

const Calendar_Detail_Color = ({ color, calendarColor, onChange }: Calendar_Detail_Color_Props) => {
  const { t } = useTranslation('calendar');

  return (
    <div className='Todo_Detail_Field'>
      <span>{t('detail.color')}</span>
      <div className='Calendar_swatches' role='radiogroup' aria-label={t('detail.color')}>
        <button
          type='button'
          role='radio'
          className={`Calendar_swatch calendar${color === null ? ' active' : ''}`}
          style={{ '--swatch': calendarColor } as CSSProperties}
          aria-checked={color === null}
          aria-label={t('colors.calendar')}
          title={t('colors.calendar')}
          onClick={() => onChange(null)}
        />
        {CALENDAR_EVENT_COLORS.map((option) => (
          <button
            key={option.key}
            type='button'
            role='radio'
            className={`Calendar_swatch${color === option.key ? ' active' : ''}`}
            style={{ '--swatch': option.hex } as CSSProperties}
            aria-checked={color === option.key}
            aria-label={t(`colors.${option.key}`)}
            title={t(`colors.${option.key}`)}
            onClick={() => onChange(option.key)}
          />
        ))}
      </div>
    </div>
  );
};

export default Calendar_Detail_Color;
