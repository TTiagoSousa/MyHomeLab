import { useTranslation } from 'react-i18next';
import type { Email_Rule_Preview } from '../../../Hooks/EmailRule/useEmailRulePreview';
import { dateLocale } from '../../../i18n';

interface Email_Rule_Test_Props {
  preview: Email_Rule_Preview | null;
  error: string;
}

const Email_Rule_Test = ({ preview, error }: Email_Rule_Test_Props) => {
  const { t } = useTranslation('email');

  if (error) return <p className='Email_Rule_Test error'>{error}</p>;
  if (!preview) return <p className='Email_Rule_Test idle'>{t('form.test.idle')}</p>;

  return (
    <div className='Email_Rule_Test'>
      {preview.matchesEverything && <p className='Email_Rule_Test_warning'>{t('form.test.everything')}</p>}
      <p className='Email_Rule_Test_count'>
        {preview.count === 0
          ? t('form.test.none')
          : t(preview.capped ? 'form.test.capped' : 'form.test.result', { count: preview.count })}
      </p>
      {preview.capped && <p className='Email_Rule_Test_warning'>{t('form.test.cappedHint')}</p>}
      {preview.samples.length > 0 && (
        <ul>
          {preview.samples.map((sample, index) => (
            <li key={index}>
              <span className='Email_Rule_Test_from'>{sample.from}</span>
              <span className='Email_Rule_Test_subject'>{sample.subject}</span>
              <span className='Email_Rule_Test_meta'>
                {sample.receivedAt ? new Date(sample.receivedAt).toLocaleDateString(dateLocale()) : ''}
                {' · '}
                {sample.inInbox ? t('form.test.inInbox') : t('form.test.archived')}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default Email_Rule_Test;
