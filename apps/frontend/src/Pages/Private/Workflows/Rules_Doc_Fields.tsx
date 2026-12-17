import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Global_Dropdown from '../../../Components/Inputs/Global_Dropdown/Global_Dropdown';
import { useDocSections } from '../../../Hooks/Docs/useDocSections';
import type { DocSection } from '../../../Hooks/Docs/docTypes';
import { Field, Segmented } from './Workflow_Fields';

const LAYOUTS = ['perAccount', 'single', 'perRule'] as const;
type Rules_Doc_Layout = (typeof LAYOUTS)[number];

interface Rules_Doc_Fields_Props {
  layout: string;
  sectionId: string;
  accountEmails: string[];
  onChange: (changes: { docLayout?: Rules_Doc_Layout; docSectionId?: string }) => void;
}

const sectionPath = (sections: DocSection[], id: string): string => {
  const names: string[] = [];
  let current = sections.find((section) => section.id === id);
  while (current) {
    names.unshift(current.name);
    const parentId: string | null = current.parentId;
    current = parentId ? sections.find((section) => section.id === parentId) : undefined;
  }
  return names.join('/');
};

const Rules_Doc_Fields = ({ layout, sectionId, accountEmails, onChange }: Rules_Doc_Fields_Props) => {
  const { t } = useTranslation('workflows');
  const { sections, createSection } = useDocSections();
  const [newFolder, setNewFolder] = useState('');
  const chosenLayout: Rules_Doc_Layout = LAYOUTS.find((value) => value === layout) ?? 'perAccount';
  const folder = sectionId ? sectionPath(sections, sectionId) || t('panel.gmail.rulesDoc.missingFolder') : 'Apps/Gmail';
  const emails = accountEmails.length ? accountEmails : [t('panel.gmail.rulesDoc.anyAccount')];
  const title = t('panel.gmail.rulesDoc.docTitle');

  const preview =
    chosenLayout === 'single'
      ? [`${folder}/${title}`]
      : emails.map((email) => (chosenLayout === 'perRule' ? `${folder}/${email}/${t('panel.gmail.rulesDoc.ruleName')}` : `${folder}/${email}/${title}`));

  const folderOptions = [
    { value: '', label: 'Apps/Gmail' },
    ...sections
      .map((section) => ({ value: section.id, label: sectionPath(sections, section.id) }))
      .sort((a, b) => a.label.localeCompare(b.label)),
  ];

  const addFolder = async () => {
    const name = newFolder.trim();
    if (!name) return;
    const created = await createSection(name, sectionId || null);
    if (!created) return;
    setNewFolder('');
    onChange({ docSectionId: created.id });
  };

  return (
    <>
      <Field label={t('panel.gmail.rulesDoc.layout')}>
        <Segmented
          value={chosenLayout}
          onChange={(value) => onChange({ docLayout: value as Rules_Doc_Layout })}
          options={LAYOUTS.map((value) => ({ value, label: t(`panel.gmail.rulesDoc.layouts.${value}`) }))}
        />
      </Field>
      <Field label={t('panel.gmail.rulesDoc.folder')} hint={t('panel.gmail.rulesDoc.folderHint')}>
        <Global_Dropdown value={sectionId} onChange={(value) => onChange({ docSectionId: value })} options={folderOptions} maxVisibleOptions={8} />
        <div className='Workflow_Inline'>
          <Global_Input value={newFolder} onChange={(event) => setNewFolder(event.target.value)} placeholder={t('panel.gmail.rulesDoc.newFolderPlaceholder')} />
          <button type='button' className='Workflow_Inline_Button' disabled={!newFolder.trim()} onClick={() => void addFolder()}>
            {t('panel.gmail.rulesDoc.createFolder')}
          </button>
        </div>
      </Field>
      <Field label={t('panel.gmail.rulesDoc.preview')}>
        <ul className='Workflow_Path_Preview'>
          {preview.map((path) => (
            <li key={path}>{path}</li>
          ))}
        </ul>
      </Field>
    </>
  );
};

export default Rules_Doc_Fields;
