import { useTranslation } from 'react-i18next';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import { useDocs } from '../../../Hooks/Docs/useDocs';
import type { Cron_Options_Panel_Props } from '../Apps/App_Cron_Job';

const LIBRARY = { search: '', kind: 'RULES', linkType: '', sort: 'title' } as const;

const Gmail_Rules_Doc_Options = ({ value, onChange, disabled }: Cron_Options_Panel_Props) => {
  const { t } = useTranslation('addons');
  const { docs } = useDocs(LIBRARY);
  const docId = typeof value.docId === 'string' ? value.docId : '';

  return (
    <div className='Update_Cron_Options'>
      <div className='Update_Cron_Options_row'>
        <label htmlFor='gmail-rules-doc'>{t('cronJobs.gmailRulesDoc.doc')}</label>
        <Global_Dropdown
          id='gmail-rules-doc'
          value={docId}
          onChange={(id) => onChange({ ...value, docId: id || null })}
          options={[{ value: '', label: t('cronJobs.gmailRulesDoc.choose') }, ...docs.map((doc) => ({ value: doc.id, label: doc.title }))]}
          disabled={disabled}
        />
      </div>
      <p className='Update_Cron_Options_note'>{t('cronJobs.gmailRulesDoc.hint')}</p>
    </div>
  );
};

export default Gmail_Rules_Doc_Options;
