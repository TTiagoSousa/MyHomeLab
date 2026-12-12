import { ConflictException } from '@nestjs/common';
import { PrismaCategoryRepository } from '../repositories/prisma/prisma-category-repository';
import { findCategory } from './findCategory';

/**
 * Apaga uma categoria vazia. Com serviços lá dentro recusa: a relação no
 * schema é `onDelete: Cascade` e apagaria os serviços sem aviso.
 */
export async function deleteCategory(
  id: string,
  userId: string,
  categoryRepository: PrismaCategoryRepository,
) {
  const category = await findCategory(id, userId, categoryRepository);
  const deleted = await categoryRepository.deleteIfEmpty(id);
  if (!deleted) {
    const services = await categoryRepository.countServices(id);
    throw new ConflictException(
      `A categoria tem ${services} serviço(s); move-os para outra categoria antes de a apagar`,
    );
  }
  await categoryRepository.decrementOrderAfter(userId, category.order);
}
