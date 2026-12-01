import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import './Email_Proposals_Notice.scss';
import type { AppNotification } from '../../../Hooks/Notifications/useNotifications';
import { useRuleProposals } from '../../../Hooks/EmailRule/useRuleProposals';
import { emailProposalsAccount } from '../../../Hooks/Notifications/notificationPage';
import { dateLocale } from '../../../i18n';
import Email_Proposal_Item from './Email_Proposal_Item';

const formatDateTime = (date: string) =>
  new Date(date).toLocaleString(dateLocale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const Email_Proposals_Notice = ({ notification }: { notification: AppNotification }) => {
  const { t } = useTranslation('notifications');
  const navigate = useNavigate();
  const accountId = emailProposalsAccount(notification);
  const { pending, loading, busy, implement, dismiss, implementAll } = useRuleProposals(accountId);

  return (
    <div className='Notifications_card active notice Email_Proposals_Notice'>
      <span className='Notifications_dot active notice' />
      <div className='Notifications_text'>
        <span className='Notifications_title'>{notification.title}</span>
        <span className='Notifications_message'>{t('emailProposals.intro', { count: pending.length })}</span>
        {!loading && pending.length === 0 && <span className='Notifications_message'>{t('emailProposals.empty')}</span>}
        <ul className='Email_Proposals_Notice_list'>
          {pending.map((proposal) => (
            <Email_Proposal_Item
              key={proposal.id}
              proposal={proposal}
              busy={busy !== null}
              onAccept={() => void implement(proposal.id)}
              onReject={() => void dismiss(proposal.id)}
            />
          ))}
        </ul>
        <span className='Notifications_time'>{t('since', { date: formatDateTime(notification.createdAt) })}</span>
      </div>
      <div className='Notifications_actions'>
        <button type='button' onClick={() => navigate(`/MyHomeLab/Apps/Gmail/Rules?account=${accountId}`)}>
          {t('emailProposals.viewRules')}
        </button>
        {pending.length > 1 && (
          <button type='button' className='Email_Proposals_Notice_all' onClick={() => void implementAll()} disabled={busy !== null}>
            {t('emailProposals.acceptAll', { count: pending.length })}
          </button>
        )}
      </div>
    </div>
  );
};

export default Email_Proposals_Notice;
