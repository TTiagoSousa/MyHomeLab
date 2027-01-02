import { useTranslation } from 'react-i18next';
import type { DaySummary } from '../../../../Hooks/Health/dayTypes';
import { formatDuration, formatSteps } from '../Shared/healthFormat';
import Water_Goal_Bar from '../Water/Water_Goal_Bar';

interface Day_Summary_Props {
  summary: DaySummary;
}

const Day_Summary = ({ summary }: Day_Summary_Props) => {
  const { t } = useTranslation('health');
  const dash = '—';
  const tiles = [
    { key: 'sleep', value: summary.sleepMin != null ? formatDuration(summary.sleepMin) : dash },
    { key: 'steps', value: summary.steps != null ? formatSteps(summary.steps) : dash },
    {
      key: 'doses',
      value: summary.dosesPlanned ? t('day.summary.dosesValue', { done: summary.dosesTaken, count: summary.dosesPlanned }) : dash,
    },
    { key: 'workout', value: summary.workoutMin != null ? t('day.items.minutes', { count: summary.workoutMin }) : dash },
    {
      key: 'kcal',
      value:
        summary.kcalEaten != null || summary.activeKcal != null || summary.burnedKcal != null
          ? `${summary.kcalEaten ?? dash} / ${summary.burnedKcal ?? summary.activeKcal ?? dash}`
          : dash,
    },
    {
      key: 'intakes',
      value:
        summary.caffeineMg != null || summary.alcoholG != null
          ? [summary.caffeineMg != null ? `${summary.caffeineMg} mg` : null, summary.alcoholG != null ? `${summary.alcoholG} g` : null]
              .filter(Boolean)
              .join(' · ')
          : dash,
    },
  ];

  return (
    <section className='Health_card Day_Summary'>
      <div className='Day_Water'>
        <div className='Day_Water_Head'>
          <span className='Health_card_title'>{t('day.summary.water')}</span>
          <span>
            {t('day.summary.waterValue', { ml: summary.waterMl.toLocaleString(), goal: summary.waterGoalMl.toLocaleString() })}
          </span>
        </div>
        <Water_Goal_Bar ml={summary.waterMl} goal={summary.waterGoalMl} />
      </div>
      <div className='Day_Tiles'>
        {tiles.map((tile) => (
          <div key={tile.key} className='Day_Tile'>
            <span>{t(`day.summary.${tile.key}`)}</span>
            <b>{tile.value}</b>
          </div>
        ))}
      </div>
    </section>
  );
};

export default Day_Summary;
