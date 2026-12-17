import { useTranslation } from 'react-i18next';
import Global_Input from '../../Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../Inputs/Global_Dropdown/Global_Dropdown';
import { activeShortcut, applyShortcut, INBOX_TIMINGS, SHORTCUTS, type Inbox_Timing, type Rule_Form } from './ruleForm';

type Rule_Flag =
  | 'markAsImportant'
  | 'markAsStarred'
  | 'stopProcessing'
  | 'removeOnlyIfRead'
  | 'markAsReadOnRemove'
  | 'importantExpiresOnStar';

interface Email_Rule_Actions_Props {
  form: Rule_Form;
  set: (changes: Partial<Rule_Form>) => void;
}

const Email_Rule_Actions = ({ form, set }: Email_Rule_Actions_Props) => {
  const { t } = useTranslation('email');
  const shortcut = activeShortcut(form);
  const archiving = form.removeFromInbox;

  const options = (values: string[], group: string) => values.map((value) => ({ value, label: t(`form.${group}.${value}`) }));

  const checkbox = (key: Rule_Flag, disabled = false, checked = form[key]) => (
    <label key={key} className={disabled ? 'disabled' : ''}>
      <input type='checkbox' checked={checked} disabled={disabled} onChange={(event) => set({ [key]: event.target.checked })} />
      {t(`form.${key}`)}
    </label>
  );

  return (
    <div className='Email_Rule_Form_Modal_Column'>
      <div className='Email_Rule_Form_Modal_Section'>{t('form.sections.does')}</div>

      <div className='Email_Rule_Pills stacked'>
        {SHORTCUTS.map((option) => (
          <button
            key={option}
            type='button'
            aria-pressed={shortcut === option}
            className={shortcut === option ? 'active' : ''}
            onClick={() => set(applyShortcut(form, option))}
          >
            <span className='Email_Rule_Pills_Check'>{shortcut === option ? '✓' : ''}</span>
            {t(`form.shortcuts.${option}`)}
          </button>
        ))}
      </div>

      <div className='Email_Rule_Form_Modal_Subsection'>{t('form.sections.inbox')}</div>
      <div className='Email_Rule_Form_Modal_Row'>
        <div className='Email_Rule_Form_Modal_Field'>
          <label>{t('form.inboxTiming')}</label>
          <Global_Dropdown
            value={form.inboxTiming}
            options={options(INBOX_TIMINGS, 'inboxTimingOptions')}
            onChange={(value) => set({ inboxTiming: value as Inbox_Timing })}
            searchable={false}
            disabled={!archiving}
          />
        </div>
        <div className='Email_Rule_Form_Modal_Field'>
          <label htmlFor='email-rule-inbox-days'>{t('form.inboxDays')}</label>
          <Global_Input
            id='email-rule-inbox-days'
            type='number'
            min='1'
            value={form.removeAfterDays}
            onChange={(event) => set({ removeAfterDays: event.target.value })}
            placeholder={t('form.inboxDaysPlaceholder')}
            disabled={!archiving || form.inboxTiming !== 'after_days'}
          />
        </div>
      </div>
      <div className='Email_Rule_Form_Modal_Checkboxes'>
        {checkbox('removeOnlyIfRead', !archiving)}
        {checkbox('markAsReadOnRemove', !archiving || form.markAsRead || form.removeOnlyIfRead, form.markAsRead || form.markAsReadOnRemove)}
      </div>
      <span className='Email_Rule_Form_Modal_Hint'>{t('form.inboxNeedsArchive')}</span>

      <div className='Email_Rule_Form_Modal_Subsection'>{t('form.sections.marks')}</div>
      <div className='Email_Rule_Form_Modal_Checkboxes'>
        {checkbox('markAsImportant')}
        {checkbox('markAsStarred')}
        {checkbox('stopProcessing')}
      </div>
      <div className='Email_Rule_Form_Modal_Row'>
        <div className='Email_Rule_Form_Modal_Field'>
          <label htmlFor='email-rule-star-days'>{t('form.starExpires')}</label>
          <Global_Input
            id='email-rule-star-days'
            type='number'
            min='1'
            value={form.starredExpiresAfterDays}
            onChange={(event) => set({ starredExpiresAfterDays: event.target.value })}
            placeholder={t('form.neverPlaceholder')}
          />
        </div>
        <div className='Email_Rule_Form_Modal_Field'>
          <label htmlFor='email-rule-important-days'>{t('form.importantExpires')}</label>
          <Global_Input
            id='email-rule-important-days'
            type='number'
            min='1'
            value={form.importantExpiresAfterDays}
            onChange={(event) => set({ importantExpiresAfterDays: event.target.value })}
            placeholder={t('form.neverPlaceholder')}
          />
        </div>
      </div>
      <div className='Email_Rule_Form_Modal_Checkboxes'>{checkbox('importantExpiresOnStar')}</div>
    </div>
  );
};

export default Email_Rule_Actions;
