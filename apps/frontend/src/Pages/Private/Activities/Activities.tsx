import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../Health/Shared/Health_Dashboard.scss';
import './Activities.scss';
import { useActivities } from '../../../Hooks/Activities/useActivities';
import type { Activity, ActivityCategory, ActivityGoal, ActivitySession } from '../../../Hooks/Activities/activityTypes';
import Health_Stat from '../Health/Shared/Health_Stat';
import Activities_Goals_Card from './Activities_Goals_Card';
import Activities_Categories_Card from './Activities_Categories_Card';
import Activities_Recent_Card from './Activities_Recent_Card';
import Activities_Category_Modal from './Activities_Category_Modal';
import Activities_Activity_Modal from './Activities_Activity_Modal';
import Activities_Goal_Modal from './Activities_Goal_Modal';
import Activities_Session_Modal from './Activities_Session_Modal';
import Activities_Session_Detail from './Activities_Session_Detail';
import { formatMinutes } from './activitiesFormat';

type Modal =
  | { kind: 'category'; existing: ActivityCategory | null }
  | { kind: 'activity'; existing: Activity | null; categoryId: string | null }
  | { kind: 'goal'; existing: ActivityGoal | null; activityId: string | null }
  | { kind: 'session'; existing: ActivitySession | null; activityId: string | null }
  | { kind: 'detail'; session: ActivitySession };

const Activities = () => {
  const { t } = useTranslation('activities');
  const activities = useActivities();
  const { data, loading, saving, error } = activities;
  const [modal, setModal] = useState<Modal | null>(null);

  const byId = new Map(
    (data?.categories ?? []).flatMap((category) =>
      category.activities.map((activity) => [activity.id, { ...activity, categoryName: category.name }] as const),
    ),
  );
  const hasActivities = byId.size > 0;
  const due = data?.goals.filter((goal) => goal.current.required) ?? [];
  const close = () => setModal(null);

  return (
    <div className='Health_Dashboard Activities'>
      <header>
        <div className='Right_Side'>
          <span>{t('title')}</span>
        </div>
        <div className='Left_Side'>
          {data && data.categories.length > 0 && (
            <>
              <button type='button' className='Health_see_all' onClick={() => setModal({ kind: 'activity', existing: null, categoryId: null })}>
                {t('list.addActivity')}
              </button>
              {hasActivities && (
                <button type='button' className='Activities_Start' onClick={() => setModal({ kind: 'session', existing: null, activityId: null })}>
                  {t('list.registerSession')}
                </button>
              )}
            </>
          )}
        </div>
      </header>

      {error && <div className='Health_empty'>{error}</div>}
      {loading && !data && <div className='Health_empty'>{t('loading')}</div>}

      {data && (
        <>
          <section className='Health_card'>
            <div className='Health_Stats columns-4'>
              <Health_Stat highlight label={t('summary.time')} value={formatMinutes(data.week.minutes)} sub={t('summary.thisWeek')} />
              <Health_Stat label={t('summary.sessions')} value={String(data.week.sessions)} sub={t('summary.thisWeek')} />
              <Health_Stat
                label={t('summary.goals')}
                value={due.length ? `${due.filter((goal) => goal.current.met).length}/${due.length}` : '—'}
                sub={t('summary.goalsHint')}
              />
              <Health_Stat
                label={t('summary.running')}
                value={String(data.running.length)}
                sub={data.running.length ? byId.get(data.running[0].activityId)?.name : t('summary.noneRunning')}
              />
            </div>
          </section>

          <Activities_Goals_Card
            goals={data.goals}
            today={data.today}
            canAdd={hasActivities}
            onAdd={() => setModal({ kind: 'goal', existing: null, activityId: null })}
            onEdit={(goal) => setModal({ kind: 'goal', existing: goal, activityId: goal.activityId })}
            onRemove={(id) => void activities.removeGoal(id)}
          />

          <Activities_Categories_Card
            categories={data.categories}
            running={data.running}
            today={data.today}
            onAddCategory={() => setModal({ kind: 'category', existing: null })}
            onEditCategory={(category) => setModal({ kind: 'category', existing: category })}
            onRemoveCategory={(id) => void activities.removeCategory(id)}
            onAddActivity={(categoryId) => setModal({ kind: 'activity', existing: null, categoryId })}
            onEditActivity={(activity) => setModal({ kind: 'activity', existing: activity, categoryId: activity.categoryId })}
            onStart={(id) => void activities.start(id)}
            onStop={(id) => void activities.stop(id)}
            onRegister={(activityId) => setModal({ kind: 'session', existing: null, activityId })}
            onGoal={(activityId) => setModal({ kind: 'goal', existing: null, activityId })}
          />

          <Activities_Recent_Card
            sessions={data.recent}
            activities={byId}
            today={data.today}
            onOpen={(session) => setModal({ kind: 'detail', session })}
          />

          {modal?.kind === 'category' && (
            <Activities_Category_Modal
              existing={modal.existing}
              saving={saving}
              onSave={(payload) => activities.saveCategory(payload, modal.existing?.id)}
              onClose={close}
            />
          )}
          {modal?.kind === 'activity' && (
            <Activities_Activity_Modal
              existing={modal.existing}
              categories={data.categories}
              categoryId={modal.categoryId}
              saving={saving}
              onSave={(payload) => activities.saveActivity(payload, modal.existing?.id)}
              onRemove={(id) => void activities.removeActivity(id)}
              onClose={close}
            />
          )}
          {modal?.kind === 'goal' && (
            <Activities_Goal_Modal
              existing={modal.existing}
              categories={data.categories}
              activityId={modal.activityId}
              saving={saving}
              onSave={(payload) => activities.saveGoal(payload, modal.existing?.id)}
              onClose={close}
            />
          )}
          {modal?.kind === 'session' && (
            <Activities_Session_Modal
              existing={modal.existing}
              categories={data.categories}
              activityId={modal.activityId}
              saving={saving}
              onSave={(payload) => activities.saveSession(payload, modal.existing?.id)}
              onClose={close}
            />
          )}
          {modal?.kind === 'detail' && (
            <Activities_Session_Detail
              sessionId={modal.session.id}
              today={data.today}
              onEdit={() => setModal({ kind: 'session', existing: modal.session, activityId: modal.session.activityId })}
              onRemove={() => void activities.removeSession(modal.session.id)}
              onClose={close}
            />
          )}
        </>
      )}
    </div>
  );
};

export default Activities;
