import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import './Update_Ask_Notice.scss';
import type { AppNotification } from '../../../Hooks/Notifications/useNotifications';
import { useUpdateAsk } from '../../../Hooks/Notifications/useUpdateAsk';
import { askPage } from '../../../Hooks/Notifications/notificationPage';
import { dateLocale } from '../../../i18n';
import Update_Answers from '../Tasks/Update_Answers';
import * as Icon from '../../../Imports/icons';

const formatDateTime = (date: string) =>
  new Date(date).toLocaleString(dateLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const subjectPart = (notification: AppNotification, index: number) => notification.subject?.split(':')[index] || null;

const docTitle = (notification: AppNotification) => /«(.+?)»/.exec(notification.title)?.[1] ?? notification.title;

const Update_Ask_Notice = ({ notification }: { notification: AppNotification }) => {
  const { t } = useTranslation('notifications');
  const navigate = useNavigate();
  const { busy, answer, approveProposal } = useUpdateAsk();
  const taskId = subjectPart(notification, 2);
  const proposals = notification.proposals ?? [];
  const options = taskId && notification.options?.length ? notification.options : null;

  return (
    <div className='Notifications_card active notice Update_Ask_Notice'>
      <span className='Notifications_dot active notice' />
      <div className='Notifications_text'>
        <span className='Notifications_title'>{notification.title}</span>
        <span className='Notifications_message clamp'>{notification.message}</span>

        {proposals.length > 0 && (
          <ul className='Update_Ask_Notice_docs'>
            {proposals.map((proposal) => {
              const proposalId = subjectPart(proposal, 1);
              return (
                <li key={proposal.id}>
                  <Icon.Doc />
                  <span className='Update_Ask_Notice_doc'>{t('ask.rules', { title: docTitle(proposal) })}</span>
                  <button type='button' onClick={() => navigate(askPage(proposal))}>
                    {t('ask.view')}
                  </button>
                  {proposalId && (
                    <button type='button' className='primary' disabled={busy} onClick={() => void approveProposal(proposalId)}>
                      {t('ask.approve')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {options && taskId && <Update_Answers options={options} busy={busy} onChoose={(option) => void answer(taskId, option)} />}

        {notification.related?.map((related) => (
          <span key={related.id} className='Notifications_related'>
            {t('related', { title: related.title, date: formatDateTime(related.createdAt) })}
          </span>
        ))}
        <span className='Notifications_time'>{t('since', { date: formatDateTime(notification.createdAt) })}</span>
      </div>
      <div className='Notifications_actions'>
        <button type='button' onClick={() => navigate(askPage(notification))}>
          {t('open')}
        </button>
      </div>
    </div>
  );
};

export default Update_Ask_Notice;
