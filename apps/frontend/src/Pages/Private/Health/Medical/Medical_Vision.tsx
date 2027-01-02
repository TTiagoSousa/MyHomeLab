import { useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { VisionPayload, VisionPrescription } from '../../../../Hooks/Health/medicalTypes';
import Health_Table_Head from '../Shared/Health_Table_Head';
import Medical_Item_Actions from './Medical_Item_Actions';
import Medical_Section from './Medical_Section';
import Medical_Vision_Form from './Medical_Vision_Form';
import { formatDate, formatDiopter, formatEye } from './medicalFormat';

interface Medical_Vision_Props {
  vision: VisionPrescription[];
  saving: boolean;
  onSave: (payload: VisionPayload, id?: string) => Promise<string | null>;
  onRemove: (id: string) => void;
}

type Editing = { vision: VisionPrescription | null } | null;

const extras = (t: TFunction, prescription: VisionPrescription) =>
  [
    prescription.addition != null ? t('medical.vision.additionShort', { value: formatDiopter(prescription.addition) }) : null,
    prescription.pupillaryMm != null ? t('medical.vision.pupillaryShort', { value: prescription.pupillaryMm }) : null,
  ]
    .filter(Boolean)
    .join(' · ') || '—';

const Medical_Vision = ({ vision, saving, onSave, onRemove }: Medical_Vision_Props) => {
  const { t } = useTranslation('health');
  const [editing, setEditing] = useState<Editing>(null);

  return (
    <>
      {editing && (
        <Medical_Vision_Form
          key={editing.vision?.id ?? 'new'}
          vision={editing.vision}
          saving={saving}
          onSave={onSave}
          onClose={() => setEditing(null)}
        />
      )}

      <Medical_Section
        title={t('medical.vision.title')}
        description={t('medical.vision.description')}
        actionLabel={t('medical.vision.add')}
        onAction={() => setEditing({ vision: null })}
      >
        {vision.length ? (
          <div className='Health_Table medical-vision'>
            <Health_Table_Head
              columns={[
                { key: 'date', label: t('medical.fields.date') },
                { key: 'kind', label: t('medical.vision.columns.kind'), optional: true },
                { key: 'right', label: t('medical.vision.columns.right') },
                { key: 'left', label: t('medical.vision.columns.left') },
                { key: 'extra', label: t('medical.vision.columns.extra'), optional: true },
                { key: 'actions', label: '' },
              ]}
            />
            <div className='Health_Table_Body'>
              {vision.map((prescription) => (
                <div key={prescription.id} className='Health_Table_Row static'>
                  <span className='Health_Table_Strong'>{formatDate(prescription.date)}</span>
                  <span className='Health_Table_Optional'>{t(`medical.vision.kinds.${prescription.kind}`)}</span>
                  <span className='Medical_Mono'>
                    {formatEye(prescription.rightSphere, prescription.rightCylinder, prescription.rightAxis)}
                  </span>
                  <span className='Medical_Mono'>
                    {formatEye(prescription.leftSphere, prescription.leftCylinder, prescription.leftAxis)}
                  </span>
                  <span className='Health_Table_Optional Medical_Mono'>{extras(t, prescription)}</span>
                  <Medical_Item_Actions
                    onEdit={() => setEditing({ vision: prescription })}
                    onRemove={() => onRemove(prescription.id)}
                  />
                  {prescription.notes && <small className='Medication_Notes'>{prescription.notes}</small>}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className='Health_empty'>{t('medical.vision.empty')}</div>
        )}
      </Medical_Section>
    </>
  );
};

export default Medical_Vision;
