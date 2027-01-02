import { useTranslation } from 'react-i18next';
import '../Shared/Health_Dashboard.scss';
import './Health_Settings.scss';
import { useHealthSettings } from '../../../../Hooks/Health/useHealthSettings';
import { useCalendars } from '../../../../Hooks/Calendar/useCalendars';
import Health_Dashboard_Header from '../Shared/Health_Dashboard_Header';
import Health_Settings_Card from './Health_Settings_Card';

const Health_Settings = () => {
  const { t } = useTranslation('health');
  const { settings, saving, saveSettings } = useHealthSettings();
  const { calendars } = useCalendars();
  const writable = calendars.filter((calendar) => !calendar.sourceUrl && !calendar.readOnly).map((calendar) => calendar.name);

  return (
    <div className='Health_Dashboard'>
      <Health_Dashboard_Header title={t('settings.title')} />

      {settings && (
        <Health_Settings_Card
          key={JSON.stringify(settings)}
          settings={settings}
          calendars={writable}
          saving={saving}
          onSave={saveSettings}
        />
      )}
    </div>
  );
};

export default Health_Settings;
