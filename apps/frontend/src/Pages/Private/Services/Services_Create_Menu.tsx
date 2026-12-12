import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as Icon from '../../../Imports/icons';
import { activateOnKey } from '../../../Service/activateOnKey';

interface Services_Create_Menu_Props {
  canAddService: boolean;
  onNewCategory: () => void;
  onNewService: () => void;
}

const Services_Create_Menu = ({ canAddService, onNewCategory, onNewService }: Services_Create_Menu_Props) => {
  const { t } = useTranslation('services');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [open]);

  const chooseCategory = () => {
    setOpen(false);
    onNewCategory();
  };

  const chooseService = () => {
    if (!canAddService) return;
    setOpen(false);
    onNewService();
  };

  return (
    <div className='Services_create'>
      <button
        type='button'
        onClick={() => setOpen((value) => !value)}
        aria-label={t('page.create')}
        aria-haspopup='menu'
        aria-expanded={open}
      >
        <Icon.Plus />
      </button>

      {open && (
        <>
          <div className='Services_create_overlay' onClick={() => setOpen(false)}></div>
          <div className='Services_create_menu' role='menu'>
            <div role='menuitem' tabIndex={0} onClick={chooseCategory} onKeyDown={activateOnKey(chooseCategory)}>
              {t('page.newCategory')}
            </div>
            <div
              role='menuitem'
              tabIndex={canAddService ? 0 : -1}
              aria-disabled={!canAddService}
              className={canAddService ? '' : 'disabled'}
              onClick={chooseService}
              onKeyDown={activateOnKey(chooseService)}
            >
              {t('page.newService')}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default Services_Create_Menu;
