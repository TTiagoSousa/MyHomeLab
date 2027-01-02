import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Modal_Shell from '../../../Components/Modals/Modal_Shell/Modal_Shell';
import Error_Boundary from '../../../Components/Error_Boundary/Error_Boundary';
import { useActivitySession } from '../../../Hooks/Activities/useActivitySession';
import type { HealthSeriesKey } from '../../../Hooks/Activities/activityTypes';
import Activities_Session_Chart from './Activities_Session_Chart';
import { dayLabel, formatMinutes, sessionRange } from './activitiesFormat';

const KINDS: HealthSeriesKey[] = ['heart', 'stress', 'hrv', 'oxygen'];
const UNITS: Record<HealthSeriesKey, string> = { heart: 'bpm', stress: '', hrv: 'ms', oxygen: '%' };

interface Activities_Session_Detail_Props {
  sessionId: string;
  today: string;
  onEdit: () => void;
  onRemove: () => void;
  onClose: () => void;
}

const Activities_Session_Detail = ({ sessionId, today, onEdit, onRemove, onClose }: Activities_Session_Detail_Props) => {
  const { t } = useTranslation('activities');
  const { detail, loading, error } = useActivitySession(sessionId);
  const [chosen, setChosen] = useState<HealthSeriesKey | null>(null);
  const [confirming, setConfirming] = useState(false);

  const available = detail ? KINDS.filter((kind) => detail.health.series[kind].length > 0) : [];
  const kind = chosen && available.includes(chosen) ? chosen : available[0] ?? null;
  const stats = detail?.health.stats;
  const before = stats?.heart && stats.heartBefore ? stats.heart.avg - stats.heartBefore.avg : null;

  const handleRemove = () => {
    if (!confirming) return setConfirming(true);
    onRemove();
    onClose();
  };

  return (
    <Modal_Shell overlayClassName='Activities_Modal_Overlay' className='Activities_Modal wide' onClose={onClose} label={t('detail.title')}>
      {loading && <p className='Activities_Empty'>{t('detail.loading')}</p>}
      {error && <p className='Activities_Modal_Error'>{error}</p>}

      {detail && (
        <>
          <div className='Activities_Modal_Head'>
            <span className='Activities_Modal_Title'>{detail.activity.name}</span>
            <span className='Activities_Modal_Subtitle'>
              {dayLabel(t, detail.session.day, today)} · {sessionRange(detail.session, detail.activity.mode)} · {formatMinutes(detail.session.minutes)}
            </span>
          </div>

          {kind ? (
            <>
              <div className='Activities_Detail_Tabs' role='tablist'>
                {available.map((option) => (
                  <button
                    key={option}
                    type='button'
                    role='tab'
                    aria-selected={option === kind}
                    className={option === kind ? 'active' : ''}
                    onClick={() => setChosen(option)}
                  >
                    {t(`detail.series.${option}`)}
                  </button>
                ))}
              </div>
              <Error_Boundary>
                <Activities_Session_Chart
                  kind={kind}
                  label={t(`detail.series.${kind}`)}
                  unit={UNITS[kind]}
                  points={detail.health.series[kind]}
                  start={detail.session.startAt}
                  end={detail.session.endAt ?? new Date().toISOString()}
                  from={detail.health.from}
                  to={detail.health.to}
                  sessionLabel={t('detail.during')}
                />
              </Error_Boundary>
              <p className='Activities_Modal_Hint'>{t('detail.margin', { count: detail.health.marginMin })}</p>
            </>
          ) : (
            <p className='Activities_Empty'>{t('detail.noData')}</p>
          )}

          <div className='Activities_Detail_Stats'>
            {stats?.heart && (
              <div>
                <span>{t('detail.stats.heart')}</span>
                <strong>{stats.heart.avg} bpm</strong>
                <small>{t('detail.stats.heartRange', { min: stats.heart.min, max: stats.heart.max })}</small>
              </div>
            )}
            {before != null && (
              <div>
                <span>{t('detail.stats.before')}</span>
                <strong>{stats?.heartBefore?.avg} bpm</strong>
                <small>{t('detail.stats.diff', { value: `${before >= 0 ? '+' : ''}${before}` })}</small>
              </div>
            )}
            {stats?.stress && (
              <div>
                <span>{t('detail.stats.stress')}</span>
                <strong>{stats.stress.avg}</strong>
                <small>{t('detail.stats.max', { value: stats.stress.max })}</small>
              </div>
            )}
            {stats?.hrv && (
              <div>
                <span>{t('detail.stats.hrv')}</span>
                <strong>{stats.hrv.avg} ms</strong>
              </div>
            )}
            {stats?.oxygen && (
              <div>
                <span>{t('detail.stats.oxygen')}</span>
                <strong>{stats.oxygen.avg}%</strong>
                <small>{t('detail.stats.min', { value: stats.oxygen.min })}</small>
              </div>
            )}
          </div>

          {detail.session.notes && <p className='Activities_Detail_Notes'>{detail.session.notes}</p>}

          <div className='Activities_Modal_Actions'>
            <button type='button' className={`Remove_Button${confirming ? ' confirm' : ''}`} onClick={handleRemove}>
              {confirming ? t('actions.confirmRemove') : t('actions.remove')}
            </button>
            <button type='button' className='Cancel_Button' onClick={onEdit} disabled={detail.session.running}>
              {t('actions.edit')}
            </button>
            <button type='button' className='Save_Button' onClick={onClose}>
              {t('actions.close')}
            </button>
          </div>
        </>
      )}
    </Modal_Shell>
  );
};

export default Activities_Session_Detail;
