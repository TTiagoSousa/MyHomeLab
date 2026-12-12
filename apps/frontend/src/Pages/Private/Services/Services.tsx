import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import './Services.scss';
import {
  useCategories,
  type Service,
  type CategoryWithServices,
  type ServiceHosting,
} from '../../../Hooks/Categories/useCategories';
import { useCategory } from '../../../Hooks/Categories/useCategory';
import { useService } from '../../../Hooks/Service/useService';
import { useAlert } from '../../../Contexts/Alert_Context';
import { SERVICE_HOSTING_OPTIONS } from '../../../Constants/serviceHosting';
import Global_Input from '../../../Components/Inputs/Global_Input/Global_Input';
import Service_Edit_Modal from '../../../Components/Modals/Service_Edit_Modal/Service_Edit_Modal';
import Service_Add_Modal from '../../../Components/Modals/Service_Add_Modal/Service_Add_Modal';
import Category_Add_Modal from '../../../Components/Modals/Category_Add_Modal/Category_Add_Modal';
import * as Icon from '../../../Imports/icons';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
  type DragStartEvent,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import Page_Help, { Page_Intro } from '../../../Components/Page_Help/Page_Help';
import Empty_State from '../../../Components/Empty_State/Empty_State';
import { activateOnKey } from '../../../Service/activateOnKey';
import Sortable_Category_Pill, { Category_Pill_Body } from './Services_Category_Pill';
import {
  Droppable_Category_Group,
  Service_Card_Body,
  Sortable_Service_Card,
  Static_Service_Card,
} from './Services_Service_Card';
import Services_Create_Menu from './Services_Create_Menu';
import { moveCategory, moveService, serviceCollisionDetection } from './servicesDrag';

type Hosting_Filter = 'ALL' | ServiceHosting;

const HOSTING_FILTERS: { value: Hosting_Filter; labelKey: string }[] = [
  { value: 'ALL', labelKey: 'services:page.all' },
  ...SERVICE_HOSTING_OPTIONS,
];

const Services = () => {
  const { t } = useTranslation('services');
  const { categories, loading: loadingCategories, fetchCategories } = useCategories();
  const { deleteCategory, reorderCategories } = useCategory();
  const { updateService, reorderServices } = useService();
  const { setAlert } = useAlert();
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [hostingFilter, setHostingFilter] = useState<Hosting_Filter>('ALL');
  const [isEditMode, setIsEditMode] = useState(false);
  const [savingEdits, setSavingEdits] = useState(false);
  const [pendingDeletedCategoryIds, setPendingDeletedCategoryIds] = useState<Set<string>>(new Set());
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [isAddCategoryOpen, setIsAddCategoryOpen] = useState(false);
  const [addServiceCategoryId, setAddServiceCategoryId] = useState<string | null>(null);

  const [localCategories, setLocalCategories] = useState<CategoryWithServices[]>(categories);
  const [activeCategoryPill, setActiveCategoryPill] = useState<CategoryWithServices | null>(null);
  const [activeServiceCard, setActiveServiceCard] = useState<Service | null>(null);

  useEffect(() => {
    if (!isEditMode) setLocalCategories(categories);
  }, [categories]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));
  const isSearching = searchQuery.trim() !== '';

  const isFiltering = isSearching || hostingFilter !== 'ALL';

  const matchesFilters = (service: Service) =>
    service.name.toLowerCase().includes(searchQuery.toLowerCase()) &&
    (hostingFilter === 'ALL' || service.hosting === hostingFilter);

  const totalServicesCount = localCategories.reduce((sum, category) => sum + category.services.length, 0);

  const visibleCategories = (selectedCategoryId
    ? localCategories.filter((category) => category.id === selectedCategoryId)
    : localCategories
  )
    .map((category) => ({
      ...category,
      services: category.services.filter(matchesFilters),
    }))
    .filter((category) => (isFiltering ? category.services.length > 0 : isEditMode || category.services.length > 0));

  const favoriteServices = localCategories
    .flatMap((category) => category.services)
    .filter((service) => service.isFavorite && matchesFilters(service));

  const handleDeleteCategory = (id: string) => {
    const category = localCategories.find((item) => item.id === id);
    if (category && category.services.length > 0) return;
    setPendingDeletedCategoryIds((prev) => new Set(prev).add(id));
    setLocalCategories((prev) => prev.filter((category) => category.id !== id));
    if (selectedCategoryId === id) setSelectedCategoryId(null);
  };

  const handleEnterEditMode = () => {
    setLocalCategories(categories);
    setPendingDeletedCategoryIds(new Set());
    setIsEditMode(true);
  };

  const handleCancelEdits = () => {
    setLocalCategories(categories);
    setPendingDeletedCategoryIds(new Set());
    setIsEditMode(false);
  };

  const handleSaveEdits = async () => {
    setSavingEdits(true);
    try {
      const survivingCategories = localCategories.filter((category) => !pendingDeletedCategoryIds.has(category.id));

      const originalServiceCategoryId = new Map(
        categories.flatMap((category) => category.services.map((service) => [service.id, category.id]))
      );

      let failed = false;

      for (const category of survivingCategories) {
        for (const service of category.services) {
          if (originalServiceCategoryId.get(service.id) !== category.id) {
            if (!(await updateService(service.id, { categoryId: category.id }, true))) failed = true;
          }
        }
      }

      if (!failed) {
        for (const id of pendingDeletedCategoryIds) {
          if (!(await deleteCategory(id))) failed = true;
        }
      }

      if (!(await reorderCategories(survivingCategories.map((category) => category.id)))) failed = true;

      for (const category of survivingCategories) {
        if (!(await reorderServices(category.id, category.services.map((service) => service.id)))) failed = true;
      }

      if (failed) setAlert({ open: true, message: t('alerts.saveIncomplete'), type: 'error' });

      setPendingDeletedCategoryIds(new Set());
      setIsEditMode(false);
      fetchCategories();
    } finally {
      setSavingEdits(false);
    }
  };

  const handleToggleFavorite = async (service: Service) => {
    const success = await updateService(service.id, { isFavorite: !service.isFavorite }, true);
    if (success) fetchCategories();
  };

  const handleCategoryDragStart = (event: DragStartEvent) => {
    const category = localCategories.find((c) => c.id === event.active.id) ?? null;
    setActiveCategoryPill(category);
  };

  const handleCategoryDragEnd = (event: DragEndEvent) => {
    setActiveCategoryPill(null);
    if (!event.over) return;
    const next = moveCategory(localCategories, String(event.active.id), String(event.over.id));
    if (next) setLocalCategories(next);
  };

  const handleServiceDragStart = (event: DragStartEvent) => {
    const id = String(event.active.id);
    const service = localCategories.flatMap((category) => category.services).find((s) => s.id === id) ?? null;
    setActiveServiceCard(service);
  };

  const handleServiceDragEnd = (event: DragEndEvent) => {
    setActiveServiceCard(null);
    if (!event.over) return;
    const next = moveService(localCategories, String(event.active.id), String(event.over.id));
    if (next) setLocalCategories(next);
  };

  return (
    <div className='Services'>
      <header>
        <div className="Right_Side">
          <span>{t('page.title')}</span>
          <Page_Help topic='shortcuts' />
        </div>
        <div className="Left_Side">
          <div className="Input_field">
            <Global_Input
              id="services-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('page.searchPlaceholder')}
            />
          </div>

          <Services_Create_Menu
            canAddService={categories.length > 0}
            onNewCategory={() => setIsAddCategoryOpen(true)}
            onNewService={() => setAddServiceCategoryId(categories[0].id)}
          />

          {isEditMode ? (
            <>
              <button onClick={handleCancelEdits} disabled={savingEdits}>
                <span>{t('common:actions.cancel')}</span>
              </button>
              <button className="active" onClick={handleSaveEdits} disabled={savingEdits}>
                <span>{t('common:actions.save')}</span>
              </button>
            </>
          ) : (
            <button type='button' onClick={handleEnterEditMode}>
              <Icon.Pencil />
              <span>{t('common:actions.edit')}</span>
            </button>
          )}
        </div>
      </header>

      <Page_Intro page='services' />

      <div className='Services_hosting'>
        <span className='Services_hosting_label'>{t('page.hosting')}</span>

        <div className='Services_hosting_options'>
          {HOSTING_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type='button'
              className={hostingFilter === filter.value ? 'active' : ''}
              onClick={() => setHostingFilter(filter.value)}
            >
              {t(filter.labelKey)}
            </button>
          ))}
        </div>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={handleCategoryDragStart}
        onDragEnd={handleCategoryDragEnd}
        onDragCancel={() => setActiveCategoryPill(null)}
      >
        <div className='Services_categories'>
          <div
            className={`Services_category Services_category_all${selectedCategoryId === null ? ' active' : ''}`}
            role='button'
            tabIndex={0}
            aria-pressed={selectedCategoryId === null}
            onClick={() => setSelectedCategoryId(null)}
            onKeyDown={activateOnKey(() => setSelectedCategoryId(null))}
          >
            <span className='Services_category_name'>{t('page.all')}</span>
            <span className='Services_category_count'>{totalServicesCount}</span>
          </div>

          <SortableContext items={localCategories.map((category) => category.id)} strategy={rectSortingStrategy}>
            {localCategories.map((category) => (
              <Sortable_Category_Pill
                key={category.id}
                category={category}
                isActive={selectedCategoryId === category.id}
                isEditMode={isEditMode}
                disabled={!isEditMode}
                onSelect={() => setSelectedCategoryId(category.id)}
                onDelete={() => handleDeleteCategory(category.id)}
              />
            ))}
          </SortableContext>

          {isEditMode && (
            <div
              className='Services_category Services_category_add'
              role='button'
              tabIndex={0}
              onClick={() => setIsAddCategoryOpen(true)}
              onKeyDown={activateOnKey(() => setIsAddCategoryOpen(true))}
            >
              <Icon.Plus />
              <span className='Services_category_name'>{t('page.newCategory')}</span>
            </div>
          )}
        </div>

        <DragOverlay>
          {activeCategoryPill && (
            <div className='Services_category_overlay'>
              <Category_Pill_Body category={activeCategoryPill} isEditMode={false} onDelete={() => {}} />
            </div>
          )}
        </DragOverlay>
      </DndContext>

      <DndContext
        sensors={sensors}
        collisionDetection={serviceCollisionDetection}
        onDragStart={handleServiceDragStart}
        onDragEnd={handleServiceDragEnd}
        onDragCancel={() => setActiveServiceCard(null)}
      >
        <div className='Services_list'>
          {!loadingCategories && categories.length === 0 && (
            <Empty_State
              title={t('empty.title')}
              text={t('empty.text')}
              actionLabel={t('empty.action')}
              onAction={() => setIsAddCategoryOpen(true)}
            />
          )}
          {selectedCategoryId === null && favoriteServices.length > 0 && (
            <div className='Services_list_group'>
              <div className='Services_list_header'>
                <span className='Services_list_title Services_list_title_favorites'>{t('page.favorites')}</span>
                <span className='Services_list_count'>{favoriteServices.length}</span>
                <div className='Services_list_separator'></div>
              </div>

              <div className='Services_list_services'>
                {favoriteServices.map((service) => (
                  <Static_Service_Card
                    key={service.id}
                    service={service}
                    isEditMode={isEditMode}
                    onOpen={() => window.open(service.link, '_blank', 'noopener,noreferrer')}
                    onEdit={() => setEditingService(service)}
                    onToggleFavorite={() => handleToggleFavorite(service)}
                  />
                ))}
              </div>
            </div>
          )}

          {visibleCategories.map((category) => (
            <div className='Services_list_group' key={category.id}>
              <div className='Services_list_header'>
                <span className='Services_list_title'>{category.name}</span>
                <span className='Services_list_count'>{category.services.length}</span>
                <div className='Services_list_separator'></div>
              </div>

              <SortableContext items={category.services.map((service) => service.id)} strategy={rectSortingStrategy}>
                <Droppable_Category_Group id={category.id}>
                  {category.services.map((service) => (
                    <Sortable_Service_Card
                      key={service.id}
                      service={service}
                      isEditMode={isEditMode}
                      disabled={!isEditMode || isFiltering}
                      onOpen={() => window.open(service.link, '_blank', 'noopener,noreferrer')}
                      onEdit={() => setEditingService(service)}
                      onToggleFavorite={() => handleToggleFavorite(service)}
                    />
                  ))}
                </Droppable_Category_Group>
              </SortableContext>

              {isEditMode && (
                <div
                  className='Services_service_add'
                  role='button'
                  tabIndex={0}
                  onClick={() => setAddServiceCategoryId(category.id)}
                  onKeyDown={activateOnKey(() => setAddServiceCategoryId(category.id))}
                >
                  <Icon.Plus />
                  <span>{t('page.newService')}</span>
                </div>
              )}
            </div>
          ))}
        </div>

        <DragOverlay>
          {activeServiceCard && (
            <div className='Services_service_overlay'>
              <Service_Card_Body
                service={activeServiceCard}
                isEditMode={false}
                onEdit={() => {}}
                onToggleFavorite={() => {}}
              />
            </div>
          )}
        </DragOverlay>
      </DndContext>

      {editingService && (
        <Service_Edit_Modal
          service={editingService}
          categories={categories}
          onClose={() => setEditingService(null)}
          onSaved={() => {
            setEditingService(null);
            fetchCategories();
          }}
        />
      )}

      {isAddCategoryOpen && (
        <Category_Add_Modal
          onClose={() => setIsAddCategoryOpen(false)}
          onSaved={() => {
            setIsAddCategoryOpen(false);
            fetchCategories();
          }}
        />
      )}

      {addServiceCategoryId && (
        <Service_Add_Modal
          categories={categories}
          defaultCategoryId={addServiceCategoryId}
          onClose={() => setAddServiceCategoryId(null)}
          onSaved={() => {
            setAddServiceCategoryId(null);
            fetchCategories();
          }}
        />
      )}
    </div>
  )
};

export default Services;
