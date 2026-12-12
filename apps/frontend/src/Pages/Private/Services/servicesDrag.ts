import { closestCenter, getFirstCollision, pointerWithin, type CollisionDetection } from '@dnd-kit/core';
import { arrayMove } from '@dnd-kit/sortable';
import type { CategoryWithServices } from '../../../Hooks/Categories/useCategories';

export const CATEGORY_DROP_PREFIX = 'category-drop-';

export const serviceCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  const collisions = pointerCollisions.length > 0 ? pointerCollisions : closestCenter(args);
  const firstCollision = getFirstCollision(collisions, 'id');
  return firstCollision != null ? [{ id: firstCollision }] : [];
};

export const moveCategory = (categories: CategoryWithServices[], activeId: string, overId: string) => {
  if (activeId === overId) return null;
  const oldIndex = categories.findIndex((category) => category.id === activeId);
  const newIndex = categories.findIndex((category) => category.id === overId);
  if (oldIndex === -1 || newIndex === -1) return null;
  return arrayMove(categories, oldIndex, newIndex);
};

export const moveService = (categories: CategoryWithServices[], activeId: string, overId: string) => {
  if (activeId === overId) return null;

  const sourceCategory = categories.find((category) => category.services.some((service) => service.id === activeId));
  if (!sourceCategory) return null;

  let destinationCategoryId: string;
  let destinationIndex: number | null = null;

  if (overId.startsWith(CATEGORY_DROP_PREFIX)) {
    destinationCategoryId = overId.slice(CATEGORY_DROP_PREFIX.length);
  } else {
    const destinationCategory = categories.find((category) => category.services.some((service) => service.id === overId));
    if (!destinationCategory) return null;
    destinationCategoryId = destinationCategory.id;
    destinationIndex = destinationCategory.services.findIndex((service) => service.id === overId);
  }

  if (destinationCategoryId === sourceCategory.id) {
    const oldIndex = sourceCategory.services.findIndex((service) => service.id === activeId);
    if (destinationIndex === null || oldIndex === destinationIndex) return null;
    const services = arrayMove(sourceCategory.services, oldIndex, destinationIndex);
    return categories.map((category) => (category.id === sourceCategory.id ? { ...category, services } : category));
  }

  const movingService = sourceCategory.services.find((service) => service.id === activeId);
  if (!movingService) return null;

  const remainingSource = sourceCategory.services.filter((service) => service.id !== activeId);
  const destinationServices = categories.find((category) => category.id === destinationCategoryId)?.services ?? [];
  const insertAt = destinationIndex ?? destinationServices.length;
  const nextDestination = [
    ...destinationServices.slice(0, insertAt),
    { ...movingService, categoryId: destinationCategoryId },
    ...destinationServices.slice(insertAt),
  ];

  return categories.map((category) => {
    if (category.id === sourceCategory.id) return { ...category, services: remainingSource };
    if (category.id === destinationCategoryId) return { ...category, services: nextDestination };
    return category;
  });
};
