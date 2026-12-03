import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { Memory_Note } from '../../../Hooks/Assistant/pendingAsk';
import { assistantSettingsPath } from '../../../Constants/assistantSettings';
import './Assistant_Memory_Note.scss';

interface Assistant_Memory_Note_Props {
  note: Memory_Note;
}

const Assistant_Memory_Note = ({ note }: Assistant_Memory_Note_Props) => {
  const { t } = useTranslation('assistant');
  const navigate = useNavigate();

  return (
    <button type='button' className='Assistant_Memory_Note' onClick={() => navigate(assistantSettingsPath('memory'))}>
      {note.saved.length > 0 && <span>{t('memoryNote.saved', { items: note.saved.join(' · ') })}</span>}
      {note.forgotten.length > 0 && <span>{t('memoryNote.forgotten', { items: note.forgotten.join(' · ') })}</span>}
    </button>
  );
};

export default Assistant_Memory_Note;
