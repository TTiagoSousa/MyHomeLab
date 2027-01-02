import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useExamReader } from '../../../../Hooks/Health/useExamReader';
import type { ExamPayload, ExtractedExam, MedicalExam } from '../../../../Hooks/Health/medicalTypes';
import Medical_Exam_Form from './Medical_Exam_Form';
import Medical_Exam_Item from './Medical_Exam_Item';
import type { MedicalLinkSources } from './medicalLinks';

interface Medical_Exams_Props {
  exams: MedicalExam[];
  links: MedicalLinkSources;
  saving: boolean;
  onFilesChange: () => void;
  onSave: (payload: ExamPayload, id: string | undefined, file: File | null) => Promise<string | null>;
  onRemove: (id: string) => void;
  initialDraft?: { draft: ExtractedExam; file: File } | null;
}

interface Editor {
  exam: MedicalExam | null;
  draft: ExtractedExam | null;
  file: File | null;
}

const Medical_Exams = ({ exams, links, saving, onSave, onRemove, onFilesChange, initialDraft }: Medical_Exams_Props) => {
  const { t } = useTranslation('health');
  const fileRef = useRef<HTMLInputElement>(null);
  const { extracting, extract } = useExamReader();
  const [editor, setEditor] = useState<Editor | null>(initialDraft ? { exam: null, ...initialDraft } : null);
  const [extractError, setExtractError] = useState('');

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setExtractError('');
    setEditor(null);
    const { draft, error } = await extract(file);
    if (fileRef.current) fileRef.current.value = '';
    if (!draft) {
      setExtractError(error ?? '');
      return;
    }
    setEditor({ exam: null, draft, file });
  };

  return (
    <>
      {editor && (
        <Medical_Exam_Form
          key={editor.exam?.id ?? (editor.draft ? 'draft' : 'new')}
          exam={editor.exam}
          draft={editor.draft}
          file={editor.file}
          links={links}
          saving={saving}
          onSave={onSave}
          onClose={() => setEditor(null)}
        />
      )}

      <section className='Health_card'>
        <div className='Health_card_head'>
          <div>
            <span className='Health_card_title'>{t('medical.exams.title')}</span>
            <p className='Health_card_description'>{t('medical.exams.description')}</p>
          </div>
          <div className='Health_card_actions'>
            <input
              ref={fileRef}
              type='file'
              accept='application/pdf'
              hidden
              onChange={(e) => void handleFile(e.target.files?.[0])}
            />
            <button type='button' className='Health_see_all' disabled={extracting} onClick={() => fileRef.current?.click()}>
              {t('medical.exams.readPdf')}
            </button>
            <button
              type='button'
              className='Health_see_all'
              disabled={extracting}
              onClick={() => setEditor({ exam: null, draft: null, file: null })}
            >
              {t('medical.exams.addManual')}
            </button>
          </div>
        </div>

        {extracting && (
          <div className='Lab_Reading Medical_Reading'>
            <span className='Health_card_title'>{t('medical.exams.reading.title')}</span>
            <p className='Health_card_description'>{t('medical.exams.reading.text')}</p>
          </div>
        )}

        {extractError && <p className='Health_Form_Error'>{extractError}</p>}

        {exams.length ? (
          <div className='Diary_Day'>
            {exams.map((exam) => (
              <Medical_Exam_Item
                key={exam.id}
                exam={exam}
                links={links}
                onFilesChange={onFilesChange}
                onEdit={() => setEditor({ exam, draft: null, file: null })}
                onRemove={() => onRemove(exam.id)}
              />
            ))}
          </div>
        ) : (
          !extracting && <div className='Health_empty'>{t('medical.exams.empty')}</div>
        )}
      </section>
    </>
  );
};

export default Medical_Exams;
