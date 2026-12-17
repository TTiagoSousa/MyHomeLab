import { ConflictException } from '@nestjs/common';
import { deleteCategory } from './helpers/deleteCategory';
import { reorderCategories } from './helpers/reorderCategories';
import { PrismaCategoryRepository } from './repositories/prisma/prisma-category-repository';

const category = { id: 'c1', userId: 'u1', name: 'Rede', order: 2 };

const repository = (deleted: boolean) => {
  const decrementOrderAfter = jest.fn().mockResolvedValue(undefined);
  const reorder = jest.fn();
  const repo = {
    findById: jest.fn().mockResolvedValue(category),
    deleteIfEmpty: jest.fn().mockResolvedValue(deleted),
    countServices: jest.fn().mockResolvedValue(3),
    decrementOrderAfter,
    findAllByUser: jest.fn().mockResolvedValue([{ id: 'a' }, { id: 'b' }]),
    reorder,
  } as unknown as PrismaCategoryRepository;
  return { repo, decrementOrderAfter, reorder };
};

describe('deleteCategory', () => {
  it('apaga uma categoria vazia e acerta a ordem', async () => {
    const { repo, decrementOrderAfter } = repository(true);
    await deleteCategory('c1', 'u1', repo);
    expect(decrementOrderAfter).toHaveBeenCalledWith('u1', 2);
  });

  it('recusa apagar uma categoria com serviços (não os apaga em cascata)', async () => {
    const { repo, decrementOrderAfter } = repository(false);
    await expect(deleteCategory('c1', 'u1', repo)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(decrementOrderAfter).not.toHaveBeenCalled();
  });
});

describe('reorderCategories', () => {
  it('recusa ids repetidos', async () => {
    const { repo, reorder } = repository(true);
    await expect(
      reorderCategories({ orderedIds: ['a', 'a'] }, 'u1', repo),
    ).rejects.toThrow('Lista de categorias inválida');
    expect(reorder).not.toHaveBeenCalled();
  });
});
