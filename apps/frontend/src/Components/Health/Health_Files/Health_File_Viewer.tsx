import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { HealthFile } from '../../../Hooks/Health/medicalTypes';
import Modal_Shell from '../../Modals/Modal_Shell/Modal_Shell';
import { healthFileUrl } from './healthFileUrl';

interface Health_File_Viewer_Props {
  files: HealthFile[];
  onClose: () => void;
}

const ZOOMS = [1, 1.5, 2, 3];

const Health_File_Viewer = ({ files, onClose }: Health_File_Viewer_Props) => {
  const { t } = useTranslation('health');
  const [zoom, setZoom] = useState(0);
  const [rotation, setRotation] = useState(0);

  return (
    <Modal_Shell overlayClassName='Health_File_Viewer_Overlay' className='Health_File_Viewer' onClose={onClose}>
      <div className='Health_File_Viewer_Bar'>
        <button type='button' className='Health_see_all' disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}>
          {t('files.zoomOut')}
        </button>
        <span>{Math.round(ZOOMS[zoom] * 100)}%</span>
        <button type='button' className='Health_see_all' disabled={zoom === ZOOMS.length - 1} onClick={() => setZoom(zoom + 1)}>
          {t('files.zoomIn')}
        </button>
        <button type='button' className='Health_see_all' onClick={() => setRotation((rotation + 90) % 360)}>
          {t('files.rotate')}
        </button>
        <button type='button' className='Health_see_all' onClick={onClose}>
          {t('files.close')}
        </button>
      </div>
      <div className={`Health_File_Viewer_Images${files.length > 1 ? ' compare' : ''}`}>
        {files.map((file) => (
          <figure key={file.id}>
            <div className='Health_File_Viewer_Frame'>
              <img
                src={healthFileUrl(file)}
                alt={file.caption ?? file.originalName ?? ''}
                style={{ transform: `scale(${ZOOMS[zoom]}) rotate(${rotation}deg)` }}
              />
            </div>
            {(file.caption || file.takenOn) && <figcaption>{[file.takenOn, file.caption].filter(Boolean).join(' · ')}</figcaption>}
          </figure>
        ))}
      </div>
    </Modal_Shell>
  );
};

export default Health_File_Viewer;
