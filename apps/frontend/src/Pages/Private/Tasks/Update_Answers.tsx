import { useTranslation } from 'react-i18next';
import type { QuestionOption } from '../../../Hooks/Board/boardTypes';
import './Update_Answers.scss';

interface Update_Answers_Props {
  options: QuestionOption[];
  busy: boolean;
  onChoose: (option: QuestionOption) => void;
}

const Update_Answers = ({ options, busy, onChoose }: Update_Answers_Props) => {
  const { t } = useTranslation('tasks');

  return (
    <div className='Update_Answers'>
      {options.map((option) => (
        <button
          type='button'
          key={option.key}
          className={option.recommended ? 'primary' : ''}
          disabled={busy}
          onClick={() => onChoose(option)}
          title={option.recommended ? t('decision.recommended') : undefined}
        >
          <span className='Update_Answers_key'>{option.key}</span>
          <span className='Update_Answers_label'>{option.label}</span>
          {option.recommended && <span className='Update_Answers_star'>{t('decision.recommendedShort')}</span>}
        </button>
      ))}
    </div>
  );
};

export default Update_Answers;
