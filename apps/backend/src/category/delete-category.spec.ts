import { ConflictException } from '@nestjs/common';
import { deleteCategory } from './helpers/deleteCategory';
import { reorderCategories } from './helpers/reorderCategories';
import { PrismaCategoryRepository } from './repositories/prisma/prisma-category-repository';

const category = { id: 'c1', userId: 'u1', name: 'Rede', order: 2 };

const repository = (deleted: boolean) =>
  ({
    findById: jest.fn().mockResolvedValue(category),
    deleteIfEmpty: jest.fn().mockResolvedValue(deleted),
    countServices: jest.fn().mockResolvedValue(3),
    decrementOrderAfter: jest.fn().mockResolvedValue(undefined),
    findAllByUser: jest.fn().mockResolvedValue([{ id: 'a' }, { id: 'b' }]),
    reorder: jest.fn(),
  }) as unknown as PrismaCategoryRepository & {
    decrementOrderAfter: jest.Mock;
    reorder: jest.Mock;
  };

describe('deleteCategory', () => {
  it('apaga uma categoria vazia e acerta a ordem', async () => {
    const repo = repository(true);
    await deleteCategory('c1', 'u1', repo);
    expect(repo.decrementOrderAfter).toHaveBeenCalledWith('u1', 2);
  });

  it('recusa apagar uma categoria com serviços (não os apaga em cascata)', async () => {
    const repo = repository(false);
    await expect(deleteCategory('c1', 'u1', repo)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(repo.decrementOrderAfter).not.toHaveBeenCalled();
  });
});

describe('reorderCategories', () => {
  it('recusa ids repetidos', async () => {
    const repo = repository(true);
    await expect(
      reorderCategories({ orderedIds: ['a', 'a'] }, 'u1', repo),
    ).rejects.toThrow('Lista de categorias inválida');
    expect(repo.reorder).not.toHaveBeenCalled();
  });
});
