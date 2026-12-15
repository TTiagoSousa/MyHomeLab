import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { CALENDAR_SYNC_INTERVALS, useCalendarSync, type CalendarSyncAccount, type CalendarSyncGroup } from '../../../Hooks/Calendar/useCalendarSync';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import { formatDateTime } from '../Tasks/taskFormat';
import * as Icon from '../../../Imports/icons';
import Calendar_Sync_Group from './Calendar_Sync_Group';
import '../../../Components/Modals/Server_Modal/Server_Modal.scss';
import '../Todos/Todo_Sync.scss';
import Modal_Shell from '../../../Components/Modals/Modal_Shell/Modal_Shell';

const NEW_GROUP = '__new';

interface Calendar_Sync_Props {
  onClose: () => void;
  onSynced: () => void;
}

const shortLabel = (account: CalendarSyncAccount) => (account.provider === 'NEXTCLOUD' ? account.label : account.label.split('@')[0]);

const Calendar_Sync = ({ onClose, onSynced }: Calendar_Sync_Props) => {
  const { t } = useTranslation('calendar');
  const navigate = useNavigate();
  const { overview, remoteLists, busy, fetchRemoteLists, saveSetting, runNow, saveGroup, removeGroup } = useCalendarSync();
  const [editing, setEditing] = useState('');

  const after = (done: boolean) => {
    if (done) onSynced();
    return done;
  };

  const intervalLabel = (minutes: number) =>
    minutes < 60 ? t('sync.interval.minutes', { count: minutes }) : minutes < 1440 ? t('sync.interval.hours', { count: minutes / 60 }) : t('sync.interval.day');

  const accountOf = (id: string) => overview?.accounts.find((account) => account.id === id);
  const calendarName = (id: string) => overview?.calendars.find((calendar) => calendar.id === id)?.name ?? '';

  const groupState = (group: CalendarSyncGroup) => {
    const errors = group.links.filter((link) => link.lastError);
    if (group.lastError || errors.length)
      return (
        <span className='Todo_Sync_State error' title={[group.lastError, ...errors.map((link) => link.lastError)].filter(Boolean).join('\n')}>
          {group.lastError ?? errors[0].lastError}
        </span>
      );
    const last = group.links.map((link) => link.lastSyncAt).filter((date): date is string => Boolean(date)).sort().pop();
    if (!last) return <span className='Todo_Sync_State'>{t('sync.waiting')}</span>;
    const events = group.links.reduce((sum, link) => sum + link.events, 0);
    return <span className='Todo_Sync_State ok'>{t('sync.syncedAt', { date: formatDateTime(last), count: events })}</span>;
  };

  const groupCalendars = (group: CalendarSyncGroup) => {
    const seen = new Map<string, string>();
    for (const link of group.links) {
      const value = calendarName(link.calendarId) || link.remoteListName;
      if (value && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value);
    }
    return [...seen.values()];
  };

  const form = (group: CalendarSyncGroup | null) => (
    <Calendar_Sync_Group
      key={group?.id ?? NEW_GROUP}
      overview={overview!}
      remoteLists={remoteLists}
      busy={busy}
      group={group}
      onFetchRemote={(accountId) => void fetchRemoteLists(accountId)}
      onSave={(payload) => saveGroup(payload, group?.id).then(after)}
      onCancel={() => setEditing('')}
    />
  );

  const card = (group: CalendarSyncGroup) => {
    const names = groupCalendars(group);
    return (
      <section key={group.id} className='Todo_Sync_Group'>
        <header>
          <span className='Todo_Sync_Group_Name'>{group.name}</span>
          <div className='Todo_Sync_Group_Actions'>
            <button type='button' disabled={busy || Boolean(editing)} onClick={() => setEditing(group.id)}>
              <Icon.Pencil />
              {t('sync.group.edit')}
            </button>
            <button
              type='button'
              className='Todo_Sync_Remove'
              disabled={busy || Boolean(editing)}
              onClick={() => void removeGroup(group.id).then(after)}
              title={t('sync.remove')}
              aria-label={t('sync.remove')}
            >
              <Icon.Close />
            </button>
          </div>
        </header>
        <div className='Todo_Sync_Group_Body'>
          <div className='Todo_Sync_Line'>
            <span className='Todo_Sync_Label'>{t('sync.group.where')}</span>
            <span className='Todo_Sync_Tags'>
              <span className='Todo_Sync_Account_Tag local'>
                <Icon.HomeLab />
                {t('sync.group.localShort')}
              </span>
              {group.accountIds.flatMap((id) => {
                const account = accountOf(id);
                if (!account) return [];
                return [
                  <span key={id} className='Todo_Sync_Account_Tag' title={account.label}>
                    {account.provider === 'NEXTCLOUD' ? <Icon.Nextcloud /> : <Icon.GoogleCalendar />}
                    {shortLabel(account)}
                  </span>,
                ];
              })}
            </span>
          </div>
          <div className='Todo_Sync_Line'>
            <span className='Todo_Sync_Label'>{t('sync.group.what')}</span>
            <span className='Todo_Sync_Summary'>
              {group.scope === 'ALL' ? t('sync.group.allSummary', { count: names.length }) : t('sync.group.someSummary', { count: names.length })}
              {names.length > 0 && <small>{names.join(' · ')}</small>}
            </span>
          </div>
          <div className='Todo_Sync_Line'>
            <span className='Todo_Sync_Label'>{t('sync.group.state')}</span>
            {groupState(group)}
          </div>
        </div>
      </section>
    );
  };

  const renderGroups = () => {
    if (!overview) return <p className='Todo_Sync_Note'>{t('loading')}</p>;
    if (!overview.accounts.length) {
      return (
        <div className='Todo_Sync_Empty'>
          <p>{t('sync.noAccount')}</p>
          <div className='Todo_Sync_Empty_Actions'>
            <button type='button' className='Save_Button' onClick={() => navigate('/MyHomeLab/Apps/GoogleCalendar')}>
              {t('sync.connectGoogle')}
            </button>
            <button type='button' className='Save_Button' onClick={() => navigate('/MyHomeLab/Apps/Nextcloud')}>
              {t('sync.connectNextcloud')}
            </button>
          </div>
        </div>
      );
    }
    return (
      <>
        {!overview.groups.length && editing !== NEW_GROUP && <p className='Todo_Sync_Note'>{t('sync.nothingYet')}</p>}
        {overview.groups.map((group) => (editing === group.id ? form(group) : card(group)))}
        {editing === NEW_GROUP ? (
          form(null)
        ) : (
          <button type='button' className='Todo_Sync_Add_Button' onClick={() => setEditing(NEW_GROUP)} disabled={busy || Boolean(editing)}>
            <Icon.Plus />
            {t('sync.group.add')}
          </button>
        )}
      </>
    );
  };

  return (
    <Modal_Shell overlayClassName='Server_Modal_Overlay' className='Server_Modal Todo_Sync Calendar_sync' onClose={onClose} busy={busy}>
      <div className='Server_Modal_Head'>
        <span className='Server_Modal_Mark'>
          <Icon.Refresh />
        </span>
        <div>
          <span className='Server_Modal_Title'>{t('sync.title')}</span>
          <span className='Server_Modal_Kind'>{t('sync.kind')}</span>
        </div>
      </div>

      {overview && (
        <div className='Todo_Sync_Settings'>
          <label className='Todo_Sync_Switch'>
            <input type='checkbox' checked={overview.enabled} disabled={busy} onChange={(e) => void saveSetting({ enabled: e.target.checked })} />
            <span>{overview.enabled ? t('sync.on') : t('sync.off')}</span>
          </label>
          <label className='Todo_Sync_Interval'>
            <span>{t('sync.interval.label')}</span>
            <Global_Dropdown
              value={String(overview.intervalMinutes)}
              options={CALENDAR_SYNC_INTERVALS.map((minutes) => ({ value: String(minutes), label: intervalLabel(minutes) }))}
              searchable={false}
              disabled={busy}
              onChange={(value) => void saveSetting({ intervalMinutes: Number(value) })}
            />
          </label>
          <span className='Todo_Sync_Last'>{overview.lastRunAt ? t('sync.lastRun', { date: formatDateTime(overview.lastRunAt) }) : t('sync.never')}</span>
          <button type='button' className='Todo_Sync_Run' disabled={busy || !overview.groups.length} onClick={() => void runNow().then(after)}>
            <Icon.Refresh />
            {t('sync.runNow')}
          </button>
        </div>
      )}

      <span className='Todo_Sync_Section'>{t('sync.groups')}</span>
      <div className='Calendar_sync_groups'>{renderGroups()}</div>

      <span className='Server_Modal_Hint'>{t('sync.rules')}</span>

      <div className='Server_Modal_Actions'>
        <button type='button' className='Save_Button' onClick={onClose} disabled={busy}>
          {t('sync.close')}
        </button>
      </div>
    </Modal_Shell>
  );
};

export default Calendar_Sync;
