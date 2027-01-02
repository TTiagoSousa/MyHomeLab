import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './Health_Files.scss';
import type { HealthFile, HealthFileOwner } from '../../../Hooks/Health/medicalTypes';
import { useHealthFiles } from '../../../Hooks/Health/useHealthFiles';
import Health_File_Viewer from './Health_File_Viewer';
import { healthFileUrl, isImage } from './healthFileUrl';

interface Health_Files_Props {
  owner: HealthFileOwner;
  ownerId: string;
  files: HealthFile[];
  onChange: () => void;
}

const Health_Files = ({ owner, ownerId, files, onChange }: Health_Files_Props) => {
  const { t } = useTranslation('health');
  const inputRef = useRef<HTMLInputElement>(null);
  const { uploading, uploadFiles, saveCaption, removeFile } = useHealthFiles(owner, ownerId, onChange);
  const [viewing, setViewing] = useState<HealthFile[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const images = files.filter(isImage);

  const togglePick = (id: string) =>
    setPicked(picked.includes(id) ? picked.filter((value) => value !== id) : [...picked.slice(-1), id]);

  const handleRemove = (id: string) => {
    if (confirmId !== id) {
      setConfirmId(id);
      return;
    }
    setConfirmId(null);
    void removeFile(id);
  };

  return (
    <div className='Health_Files'>
      {files.length > 0 && (
        <div className='Health_Files_Grid'>
          {files.map((file) => (
            <figure key={file.id} className={picked.includes(file.id) ? 'picked' : ''}>
              {isImage(file) ? (
                <button type='button' className='Health_Files_Thumb' onClick={() => setViewing([file])}>
                  <img src={healthFileUrl(file, true)} alt={file.caption ?? file.originalName ?? ''} loading='lazy' />
                </button>
              ) : (
                <a className='Health_Files_Thumb document' href={healthFileUrl(file)} target='_blank' rel='noreferrer'>
                  {file.mime === 'application/pdf' ? 'PDF' : file.mime.split('/')[1]?.toUpperCase()}
                </a>
              )}
              <figcaption>
                <input
                  type='text'
                  defaultValue={file.caption ?? ''}
                  maxLength={300}
                  placeholder={t('files.captionPlaceholder')}
                  aria-label={t('files.caption')}
                  onBlur={(e) => {
                    if (e.target.value !== (file.caption ?? '')) void saveCaption(file.id, e.target.value);
                  }}
                />
                <span className='Health_Files_Actions'>
                  {isImage(file) && images.length > 1 && (
                    <button type='button' aria-pressed={picked.includes(file.id)} onClick={() => togglePick(file.id)}>
                      {t('files.pick')}
                    </button>
                  )}
                  <button
                    type='button'
                    className={confirmId === file.id ? 'danger' : ''}
                    onClick={() => handleRemove(file.id)}
                    onBlur={() => setConfirmId(null)}
                  >
                    {confirmId === file.id ? t('files.confirmRemove') : t('files.remove')}
                  </button>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      )}

      <div className='Health_Files_Bar'>
        <input
          ref={inputRef}
          type='file'
          accept='image/jpeg,image/png,image/webp,image/heic,application/pdf'
          multiple
          hidden
          onChange={(e) => {
            const chosen = Array.from(e.target.files ?? []);
            if (inputRef.current) inputRef.current.value = '';
            if (chosen.length) void uploadFiles(chosen);
          }}
        />
        <button type='button' className='Health_see_all' disabled={uploading} onClick={() => inputRef.current?.click()}>
          {uploading ? t('files.uploading') : t('files.add')}
        </button>
        {picked.length === 2 && (
          <button
            type='button'
            className='Health_see_all'
            onClick={() => setViewing(files.filter((file) => picked.includes(file.id)))}
          >
            {t('files.compare')}
          </button>
        )}
        {!files.length && <small>{t('files.hint')}</small>}
      </div>

      {viewing && <Health_File_Viewer files={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
};

export default Health_Files;
