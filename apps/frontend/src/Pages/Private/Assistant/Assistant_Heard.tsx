import { useTranslation } from 'react-i18next';

interface Assistant_Heard_Props {
  seenBy?: string[];
}

const Assistant_Heard = ({ seenBy }: Assistant_Heard_Props) => {
  const { t } = useTranslation('assistant');
  if (!seenBy) return null;
  return (
    <span className={`Assistant_Msg_heard${seenBy.length ? ' seen' : ''}`} aria-live='polite'>
      {seenBy.length ? t('conversation.heardBy', { names: seenBy.join(', ') }) : t('conversation.heard')}
    </span>
  );
};

export default Assistant_Heard;
