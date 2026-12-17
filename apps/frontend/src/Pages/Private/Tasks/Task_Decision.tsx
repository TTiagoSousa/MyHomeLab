import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useDocProposals } from '../../../Hooks/Docs/useDocProposals';
import { answerText } from '../../../Hooks/Notifications/useUpdateAsk';
import Doc_Proposal_Card from '../Docs/Doc_Proposal_Card';
import Update_Answers from './Update_Answers';
import type { BoardState, QuestionOption, TaskDetail } from '../../../Hooks/Board/boardTypes';
import '../Docs/Doc_Proposals.scss';

interface Task_Decision_Props {
  task: TaskDetail;
  states: BoardState[];
  saving: boolean;
  onMove: (stateId: string) => Promise<boolean>;
  onAnswer: (body: string) => Promise<boolean>;
  onChanged: () => void;
}

const Task_Decision = ({ task, states, saving, onMove, onAnswer, onChanged }: Task_Decision_Props) => {
  const { t } = useTranslation('tasks');
  const navigate = useNavigate();
  const { proposals, busyId, approveProposal, rejectProposal } = useDocProposals();

  const update = task.update;
  const waiting = update?.status === 'WAITING';
  const own = proposals.filter((proposal) => proposal.taskId === task.id);
  const options = update?.questionOptions?.length ? update.questionOptions : null;

  const move = (...keys: string[]) => {
    const state = keys.map((key) => states.find((item) => item.key === key)).find(Boolean);
    if (state) void onMove(state.id);
  };

  const approve = async (proposalId: string, content?: string) => {
    if (await approveProposal(proposalId, content)) onChanged();
  };

  const reject = async (proposalId: string) => {
    if (await rejectProposal(proposalId)) onChanged();
  };

  const choose = async (option: QuestionOption) => {
    if (await onAnswer(answerText(option))) onChanged();
  };

  return (
    <>
      {update && waiting && (
        <section className='Task_Decision'>
          <span className='Task_Decision_Label'>{t('decision.asks')}</span>
          <p>{update.question ?? t('decision.noQuestion')}</p>
          {options ? (
            <Update_Answers options={options} busy={saving} onChoose={(option) => void choose(option)} />
          ) : (
            <div className='Task_Decision_Actions'>
              <button type='button' className='primary' disabled={saving} onClick={() => move('ready')}>
                {t('decision.install')}
              </button>
              <button type='button' disabled={saving} onClick={() => move('recheck', 'later')}>
                {t('decision.later')}
              </button>
              <button type='button' className='danger' disabled={saving} onClick={() => move('cancelled')}>
                {t('decision.cancel')}
              </button>
            </div>
          )}
          <span className='Task_Decision_Hint'>{t(own.length ? 'decision.hintWithProposal' : options ? 'decision.hintOptions' : 'decision.hint')}</span>
        </section>
      )}

      {own.map((proposal) => (
        <section key={proposal.id} className='Task_Decision'>
          <span className='Task_Decision_Label'>{t('decision.proposal')}</span>
          <Doc_Proposal_Card
            proposal={proposal}
            busy={saving || busyId === proposal.id}
            onApprove={(content) => void approve(proposal.id, content)}
            onReject={() => void reject(proposal.id)}
          />
        </section>
      ))}

      {update && (
        <div className='Task_Update_Box'>
          <span>{t('detail.update', { from: update.fromVersion, to: update.toVersion })}</span>
          {update.logDocId && (
            <button type='button' className='Tasks_Ghost' onClick={() => navigate(`/MyHomeLab/Docs/${update.logDocId}`)}>
              {t('detail.openLog')}
            </button>
          )}
        </div>
      )}
    </>
  );
};

export default Task_Decision;
