import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useDroppable } from '@dnd-kit/core';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Service } from '../../../Hooks/Categories/useCategories';
import * as Icon from '../../../Imports/icons';
import { activateOnKey } from '../../../Service/activateOnKey';

interface Service_Card_Body_Props {
  service: Service;
  isEditMode: boolean;
  onEdit: () => void;
  onToggleFavorite: () => void;
}

export const Service_Card_Body = ({ service, isEditMode, onEdit, onToggleFavorite }: Service_Card_Body_Props) => {
  const { t } = useTranslation('services');

  return (
    <>
      <button
        type='button'
        className={`Services_service_favorite${service.isFavorite ? ' active' : ''}`}
        aria-label={t(service.isFavorite ? 'page.removeFavorite' : 'page.addFavorite')}
        aria-pressed={service.isFavorite}
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite();
        }}
      >
        <Icon.Star filled={service.isFavorite} />
      </button>

      <div className='Services_service_abbreviation' style={{ backgroundColor: service.color }} aria-hidden='true'>
        {service.abbreviation}
      </div>
      <div className='Services_service_info'>
        <span className='Services_service_name'>{service.name}</span>
        <span className='Services_service_url'>{service.link}</span>
      </div>

      {isEditMode && (
        <button
          type='button'
          className='Services_service_edit'
          aria-label={t('page.editService')}
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
        >
          <Icon.Pencil />
        </button>
      )}
    </>
  );
};

interface Static_Service_Card_Props {
  service: Service;
  isEditMode: boolean;
  onOpen: () => void;
  onEdit: () => void;
  onToggleFavorite: () => void;
}

export const Static_Service_Card = ({ service, isEditMode, onOpen, onEdit, onToggleFavorite }: Static_Service_Card_Props) => (
  <div
    className='Services_service'
    role={isEditMode ? undefined : 'link'}
    tabIndex={isEditMode ? undefined : 0}
    onClick={() => !isEditMode && onOpen()}
    onKeyDown={activateOnKey(() => !isEditMode && onOpen())}
  >
    <Service_Card_Body service={service} isEditMode={isEditMode} onEdit={onEdit} onToggleFavorite={onToggleFavorite} />
  </div>
);

interface Sortable_Service_Card_Props extends Static_Service_Card_Props {
  disabled: boolean;
}

export const Sortable_Service_Card = ({
  service,
  isEditMode,
  disabled,
  onOpen,
  onEdit,
  onToggleFavorite,
}: Sortable_Service_Card_Props) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: service.id,
    disabled,
  });

  return (
    <div
      ref={setNodeRef}
      className='Services_service'
      onClick={() => !isEditMode && onOpen()}
      onKeyDown={activateOnKey(() => !isEditMode && onOpen())}
      style={{ transform: CSS.Transform.toString(transform), transition: transition ?? undefined, opacity: isDragging ? 0.4 : 1 }}
      {...attributes}
      role={isEditMode ? 'button' : 'link'}
      {...listeners}
    >
      <Service_Card_Body service={service} isEditMode={isEditMode} onEdit={onEdit} onToggleFavorite={onToggleFavorite} />
    </div>
  );
};

interface Droppable_Category_Group_Props {
  id: string;
  children: ReactNode;
}

export const Droppable_Category_Group = ({ id, children }: Droppable_Category_Group_Props) => {
  const { setNodeRef } = useDroppable({ id: `category-drop-${id}` });
  return (
    <div className='Services_list_services' ref={setNodeRef}>
      {children}
    </div>
  );
};
