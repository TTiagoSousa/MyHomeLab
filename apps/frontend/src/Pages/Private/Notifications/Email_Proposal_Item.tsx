import { useTranslation } from 'react-i18next';
import type { RuleProposal } from '../../../Hooks/EmailRule/useRuleProposals';
import { proposalActions, proposalConditions } from './proposalSummary';

interface Email_Proposal_Item_Props {
  proposal: RuleProposal;
  busy: boolean;
  onAccept: () => void;
  onReject: () => void;
}

const Email_Proposal_Item = ({ proposal, busy, onAccept, onReject }: Email_Proposal_Item_Props) => {
  const { t } = useTranslation('notifications');
  const { rule, evidence } = proposal;

  return (
    <li className='Email_Proposal_Item'>
      <div className='Email_Proposal_Item_info'>
        <span className='Email_Proposal_Item_name'>{rule.name || t('email:proposals.unnamed')}</span>
        <span className='Email_Proposal_Item_reason'>{proposal.reason}</span>
        <span className='Email_Proposal_Item_line'>
          {t('email:proposals.when')}: {proposalConditions(rule, t).join(' · ') || '—'}
        </span>
        <span className='Email_Proposal_Item_line'>
          {t('email:proposals.does')}: {proposalActions(rule, t).join(' · ') || '—'}
        </span>
        {evidence && (
          <span className='Email_Proposal_Item_evidence'>
            {t('email:proposals.evidence', { emails: evidence.emails, unread: evidence.unread, bulk: evidence.bulk })}
          </span>
        )}
      </div>
      <div className='Email_Proposal_Item_actions'>
        <button type='button' className='Email_Proposal_Item_reject' onClick={onReject} disabled={busy}>
          {t('emailProposals.reject')}
        </button>
        <button type='button' className='Email_Proposal_Item_accept' onClick={onAccept} disabled={busy}>
          {t('emailProposals.accept')}
        </button>
      </div>
    </li>
  );
};

export default Email_Proposal_Item;
