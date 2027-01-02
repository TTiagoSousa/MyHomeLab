import { useTranslation } from 'react-i18next';
import type { HealthImportStatus } from '../../../Hooks/Health/healthTypes';
import { daysSince, formatDay } from './Shared/healthFormat';

const STALE_DAYS = 7;

const TAB_KEYS: Record<string, string> = {
  sleep: 'sleep',
  heart: 'heart',
  skinTemperature: 'skin',
  bloodOxygen: 'oxygen',
  stress: 'stress',
  steps: 'steps',
  exercise: 'exercise',
};

interface Health_Data_Status_Props {
  status: HealthImportStatus;
  onImport: () => void;
}

const Health_Data_Status = ({ status, onImport }: Health_Data_Status_Props) => {
  const { t } = useTranslation('health');
  const stale = status.huawei
    .map((entry) => ({ ...entry, ago: daysSince(entry.lastDay) }))
    .filter((entry) => entry.ago > STALE_DAYS);
  const openGymError = status.openGym?.isActive && status.openGym.lastError;
  if (!stale.length && !openGymError) return null;

  return (
    <section className='Health_Data_Status'>
      {stale.length > 0 && (
        <div className='Health_Data_Status_Row'>
          <div>
            <span className='Health_Data_Status_Title'>{t('dataStatus.staleTitle')}</span>
            <p>
              {stale
                .map((entry) =>
                  t('dataStatus.until', {
                    name: t(`tabs.${TAB_KEYS[entry.key]}`),
                    day: formatDay(entry.lastDay, false),
                    count: entry.ago,
                  }),
                )
                .join(' · ')}
            </p>
          </div>
          <button type='button' className='Health_add' onClick={onImport}>
            {t('dataStatus.import')}
          </button>
        </div>
      )}
      {openGymError && (
        <div className='Health_Data_Status_Row'>
          <div>
            <span className='Health_Data_Status_Title'>{t('dataStatus.openGymError')}</span>
            <p>{status.openGym?.lastError}</p>
          </div>
        </div>
      )}
    </section>
  );
};

export default Health_Data_Status;
