import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import '../Shared/Health_Dashboard.scss';
import '../Medical/Medical.scss';
import { BASE_URL } from '../../../../config/urls';
import { End_Points } from '../../../../Service/endPoints';
import { useLabs } from '../../../../Hooks/Health/useLabs';
import { useLabEditor } from '../../../../Hooks/Health/useLabEditor';
import { useExamReader } from '../../../../Hooks/Health/useExamReader';
import { useMedical } from '../../../../Hooks/Health/useMedical';
import { useHealthConditions } from '../../../../Hooks/Health/useHealthConditions';
import { useHealthDocuments } from '../../../../Hooks/Health/useHealthDocuments';
import type { HealthDocument, HealthDocumentRead } from '../../../../Hooks/Health/healthTypes';
import type { ExtractedExam } from '../../../../Hooks/Health/medicalTypes';
import Lab_Report_Modal, { type Lab_Report_Initial } from '../../../../Components/Modals/Lab_Report_Modal/Lab_Report_Modal';
import Confirm_Button from '../../../../Components/Buttons/Confirm_Button/Confirm_Button';
import Health_Dashboard_Header from '../Shared/Health_Dashboard_Header';
import Health_Table_Head from '../Shared/Health_Table_Head';
import { formatDay } from '../Shared/healthFormat';
import Medical_Exams from '../Medical/Medical_Exams';
import Document_Form from './Document_Form';
import { DOCUMENT_TABS, type DocumentTab } from './documentFormat';

interface DocumentEditor {
  document: HealthDocument | null;
  draft: HealthDocumentRead | null;
  file: File | null;
}

interface LabEditor {
  initial: Lab_Report_Initial;
  file: File;
}

const Documents = () => {
  const { t } = useTranslation('health');
  const navigate = useNavigate();
  const fileRef = useRef<HTMLInputElement>(null);
  const labs = useLabs();
  const labEditor = useLabEditor();
  const examReader = useExamReader();
  const { medical, saving: savingExam, fetchMedical, saveExam, removeItem } = useMedical();
  const { conditions } = useHealthConditions();
  const { documents, saving, reading, error, readFile, saveDocument, removeDocument } = useHealthDocuments();
  const [tab, setTab] = useState<DocumentTab>('labs');
  const [editor, setEditor] = useState<DocumentEditor | null>(null);
  const [labDraft, setLabDraft] = useState<LabEditor | null>(null);
  const [examDraft, setExamDraft] = useState<{ draft: ExtractedExam; file: File } | null>(null);
  const [readError, setReadError] = useState('');
  const busy = reading || labEditor.extracting || examReader.extracting;

  const links = {
    conditions,
    illnesses: medical?.illnesses ?? [],
    appointments: medical?.appointments ?? [],
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setReadError('');
    if (fileRef.current) fileRef.current.value = '';
    const { read, error: failure } = await readFile(file);
    if (!read) {
      setReadError(failure ?? '');
      return;
    }
    if (read.type === 'LAB' && file.type === 'application/pdf') {
      const { draft, error: labFailure } = await labEditor.extract(file);
      if (!draft) return setReadError(labFailure ?? '');
      setTab('labs');
      setLabDraft({ initial: { ...draft, notes: null, conditionId: read.conditionId }, file });
      return;
    }
    if (read.type === 'IMAGING' && file.type === 'application/pdf') {
      const { draft, error: examFailure } = await examReader.extract(file);
      if (!draft) return setReadError(examFailure ?? '');
      setTab('imaging');
      setExamDraft({ draft, file });
      return;
    }
    setTab('others');
    setEditor({ document: null, draft: read, file });
  };

  return (
    <div className='Health_Dashboard'>
      <Health_Dashboard_Header
        title={t('documents.title')}
        action={
          <>
            <input
              ref={fileRef}
              type='file'
              accept='application/pdf,image/jpeg,image/png,image/webp'
              hidden
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            <button type='button' className='Health_see_all' disabled={busy} onClick={() => fileRef.current?.click()}>
              {t('documents.upload')}
            </button>
          </>
        }
      />

      <p className='Health_card_description'>{t('documents.description')}</p>

      {busy && (
        <section className='Health_card Lab_Reading'>
          <span className='Health_card_title'>{t('documents.reading.title')}</span>
          <p className='Health_card_description'>{t('documents.reading.text')}</p>
        </section>
      )}
      {readError && <div className='Health_empty'>{readError}</div>}
      {error && <div className='Health_empty'>{error}</div>}

      <div className='Diary_Kinds' role='tablist'>
        {DOCUMENT_TABS.map((option) => (
          <button
            key={option}
            type='button'
            role='tab'
            aria-selected={tab === option}
            className={tab === option ? 'active' : ''}
            onClick={() => setTab(option)}
          >
            {t(`documents.tabs.${option}`)}
          </button>
        ))}
      </div>

      {tab === 'labs' && (
        <section className='Health_card'>
          <div className='Health_card_head'>
            <div>
              <span className='Health_card_title'>{t('documents.labs.title', { count: labs.reports.length })}</span>
              <p className='Health_card_description'>{t('documents.labs.description')}</p>
            </div>
            <div className='Health_card_actions'>
              <button type='button' className='Health_see_all' onClick={() => navigate('/MyHomeLab/Health/Labs')}>
                {t('documents.labs.openTable')}
              </button>
            </div>
          </div>
          {labs.reports.length ? (
            <div className='Health_Table documents-labs'>
              <Health_Table_Head
                columns={[
                  { key: 'date', label: t('documents.columns.date') },
                  { key: 'lab', label: t('documents.columns.lab') },
                  { key: 'values', label: t('documents.columns.values'), optional: true },
                  { key: 'condition', label: t('documents.columns.condition'), optional: true },
                  { key: 'actions', label: '' },
                ]}
              />
              <div className='Health_Table_Body'>
                {labs.reports.map((report) => (
                  <div key={report.id} className={`Health_Table_Row static${report.outOfRange ? ' flagged' : ''}`}>
                    <span className='Health_Table_Day'>{formatDay(report.collectedAt, false)}</span>
                    <span className='Health_Table_Strong'>{report.lab ?? '—'}</span>
                    <span className='Health_Table_Optional'>
                      {t('documents.labs.values', { count: report.results })}
                      {report.outOfRange > 0 && ` · ${t('labs.outCount', { count: report.outOfRange })}`}
                    </span>
                    <span className='Health_Table_Optional'>{report.conditionName ?? '—'}</span>
                    <span className='Health_Table_Actions'>
                      <button type='button' className='Health_see_all' onClick={() => navigate(`/MyHomeLab/Health/Labs/${report.id}`)}>
                        {t('documents.open')}
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className='Health_empty'>{t('documents.labs.empty')}</div>
          )}
        </section>
      )}

      {tab === 'imaging' && medical && (
        <Medical_Exams
          key={examDraft ? 'draft' : 'list'}
          exams={medical.exams}
          links={links}
          saving={savingExam}
          initialDraft={examDraft}
          onSave={async (payload, id, file) => {
            const failure = await saveExam(payload, id, file);
            if (!failure) setExamDraft(null);
            return failure;
          }}
          onRemove={(id) => void removeItem('exams', id)}
          onFilesChange={() => void fetchMedical()}
        />
      )}

      {tab === 'others' && (
        <>
          {editor && (
            <Document_Form
              key={editor.document?.id ?? (editor.draft ? 'draft' : 'new')}
              document={editor.document}
              draft={editor.draft}
              file={editor.file}
              conditions={conditions}
              saving={saving}
              onSave={saveDocument}
              onClose={() => setEditor(null)}
            />
          )}
          <section className='Health_card'>
            <div className='Health_card_head'>
              <div>
                <span className='Health_card_title'>{t('documents.others.title', { count: documents.length })}</span>
                <p className='Health_card_description'>{t('documents.others.description')}</p>
              </div>
              <div className='Health_card_actions'>
                <button type='button' className='Health_see_all' onClick={() => setEditor({ document: null, draft: null, file: null })}>
                  {t('documents.others.add')}
                </button>
              </div>
            </div>
            {documents.length ? (
              <div className='Health_Table documents-others'>
                <Health_Table_Head
                  columns={[
                    { key: 'date', label: t('documents.columns.date') },
                    { key: 'kind', label: t('documents.columns.kind') },
                    { key: 'title', label: t('documents.columns.title') },
                    { key: 'condition', label: t('documents.columns.condition'), optional: true },
                    { key: 'actions', label: '' },
                  ]}
                />
                <div className='Health_Table_Body'>
                  {documents.map((document) => (
                    <div key={document.id} className='Health_Table_Row static'>
                      <span className='Health_Table_Day'>{formatDay(document.date, false)}</span>
                      <span>{t(`documents.kinds.${document.kind}`)}</span>
                      <span className='Health_Table_Strong' title={document.summary ?? undefined}>
                        {document.title}
                        {document.issuer && <small className='Documents_Issuer'>{document.issuer}</small>}
                      </span>
                      <span className='Health_Table_Optional'>{document.conditionName ?? '—'}</span>
                      <span className='Health_Table_Actions'>
                        {document.hasFile && (
                          <a
                            className='Health_see_all'
                            href={`${BASE_URL}${End_Points.Health_Document_File_Endpoint(document.id)}`}
                            target='_blank'
                            rel='noreferrer'
                          >
                            {t('documents.open')}
                          </a>
                        )}
                        <button type='button' className='Health_see_all' onClick={() => setEditor({ document, draft: null, file: null })}>
                          {t('documents.edit')}
                        </button>
                        <Confirm_Button
                          className='Health_see_all danger'
                          label={t('weight.remove')}
                          confirmLabel={t('weight.confirmRemove')}
                          onConfirm={() => void removeDocument(document.id)}
                        />
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className='Health_empty'>{t('documents.others.empty')}</div>
            )}
          </section>
        </>
      )}

      {labDraft && (
        <Lab_Report_Modal
          initial={labDraft.initial}
          source='PDF'
          file={labDraft.file}
          onClose={() => setLabDraft(null)}
          onSaved={() => {
            setLabDraft(null);
            void labs.fetchLabs();
          }}
        />
      )}
    </div>
  );
};

export default Documents;
