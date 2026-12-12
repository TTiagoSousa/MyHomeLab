import { useTranslation } from 'react-i18next';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { CategoryWithServices } from '../../../Hooks/Categories/useCategories';
import * as Icon from '../../../Imports/icons';
import { activateOnKey } from '../../../Service/activateOnKey';

interface Category_Pill_Body_Props {
  category: CategoryWithServices;
  isEditMode: boolean;
  onDelete: () => void;
}

export const Category_Pill_Body = ({ category, isEditMode, onDelete }: Category_Pill_Body_Props) => {
  const { t } = useTranslation('services');
  const hasServices = category.services.length > 0;

  return (
    <>
      <span className='Services_category_name'>{category.name}</span>
      <span className='Services_category_count'>{category.services.length}</span>

      {isEditMode && (
        <button
          type='button'
          className='Services_category_delete'
          disabled={hasServices}
          title={hasServices ? t('page.categoryNotEmpty') : undefined}
          aria-label={t('page.deleteCategory')}
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          <Icon.Close />
        </button>
      )}
    </>
  );
};

interface Sortable_Category_Pill_Props {
  category: CategoryWithServices;
  isActive: boolean;
  isEditMode: boolean;
  disabled: boolean;
  onSelect: () => void;
  onDelete: () => void;
}

const Sortable_Category_Pill = ({
  category,
  isActive,
  isEditMode,
  disabled,
  onSelect,
  onDelete,
}: Sortable_Category_Pill_Props) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: category.id,
    disabled,
  });

  return (
    <div
      ref={setNodeRef}
      className={`Services_category${isActive ? ' active' : ''}`}
      onClick={onSelect}
      onKeyDown={activateOnKey(onSelect)}
      style={{ transform: CSS.Transform.toString(transform), transition: transition ?? undefined, opacity: isDragging ? 0.4 : 1 }}
      {...attributes}
      aria-pressed={isActive}
      {...listeners}
    >
      <Category_Pill_Body category={category} isEditMode={isEditMode} onDelete={onDelete} />
    </div>
  );
};

export default Sortable_Category_Pill;
