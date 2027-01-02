import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { IllnessEpisode, IllnessPayload } from '../../../../Hooks/Health/medicalTypes';
import Health_Files from '../../../../Components/Health/Health_Files/Health_Files';
import Medical_Detail from './Medical_Detail';
import Medical_Illness_Form from './Medical_Illness_Form';
import Medical_Item_Actions from './Medical_Item_Actions';
import Medical_Section from './Medical_Section';
import type { MedicalLinkSources } from './medicalLinks';
import { daysBetween, formatDate, todayInput } from './medicalFormat';

interface Medical_Illnesses_Props {
  links: MedicalLinkSources;
  illnesses: IllnessEpisode[];
  saving: boolean;
  onSave: (payload: IllnessPayload, id?: string) => Promise<string | null>;
  onRemove: (id: string) => void;
  onFilesChange: () => void;
}

type Editing = { illness: IllnessEpisode | null } | null;

const Medical_Illnesses = ({ illnesses, links, saving, onSave, onRemove, onFilesChange }: Medical_Illnesses_Props) => {
  const { t } = useTranslation('health');
  const [editing, setEditing] = useState<Editing>(null);
  const today = todayInput();

  return (
    <>
      {editing && (
        <Medical_Illness_Form
          key={editing.illness?.id ?? 'new'}
          illness={editing.illness}
          links={links}
          saving={saving}
          onSave={onSave}
          onClose={() => setEditing(null)}
        />
      )}

      <Medical_Section
        title={t('medical.illnesses.title')}
        description={t('medical.illnesses.description')}
        actionLabel={t('medical.illnesses.add')}
        onAction={() => setEditing({ illness: null })}
      >
        {illnesses.length ? (
          <div className='Diary_Day'>
            {illnesses.map((illness) => {
              const days = daysBetween(illness.startDate, illness.endDate ?? today) + 1;
              return (
                <div key={illness.id} className={`Diary_Entry Medical_Entry${illness.endDate ? '' : ' ongoing'}`}>
                  <div className='Diary_Entry_Head'>
                    <em>
                      {formatDate(illness.startDate)}
                      {illness.endDate ? ` → ${formatDate(illness.endDate)}` : ''}
                    </em>
                    <span className='Diary_Kind'>{illness.name}</span>
                    <span className='Medical_Badge'>
                      {illness.endDate
                        ? t('medical.illnesses.duration', { count: days })
                        : t('medical.illnesses.ongoing', { count: days })}
                    </span>
                    <Medical_Item_Actions onEdit={() => setEditing({ illness })} onRemove={() => onRemove(illness.id)} />
                  </div>
                  <Medical_Detail label={t('medical.fields.symptoms')} value={illness.symptoms} />
                  <Medical_Detail label={t('medical.fields.medication')} value={illness.medication} />
                  <Medical_Detail label={t('medical.fields.notes')} value={illness.notes} />
                  <Health_Files owner='illness' ownerId={illness.id} files={illness.files} onChange={onFilesChange} />
                </div>
              );
            })}
          </div>
        ) : (
          <div className='Health_empty'>{t('medical.illnesses.empty')}</div>
        )}
      </Medical_Section>
    </>
  );
};

export default Medical_Illnesses;
