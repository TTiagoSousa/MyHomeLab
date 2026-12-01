import { ConflictException, NotFoundException } from '@nestjs/common';
import { House } from 'src/generated/prisma/client/client';
import { createHouse } from './createHouse';
import { updateHouse } from './updateHouse';
import { deleteHouse } from './deleteHouse';
import { findAllHouses } from './findAllHouses';

const house = (over: Partial<House> = {}): House => ({
  id: 'house-1',
  userId: 'user-1',
  name: 'Lisboa',
  address: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  ...over,
});

const repo = () => ({
  findById: jest.fn(),
  findByUserAndName: jest.fn(),
  findAllByUserWithCounts: jest.fn(),
  create: jest.fn((data: object) => Promise.resolve({ id: 'new', ...data })),
  update: jest.fn((id: string, data: object) =>
    Promise.resolve({ id, ...data }),
  ),
  delete: jest.fn(),
});

describe('casas', () => {
  it('cria com o nome sem espaços e a morada vazia como null', async () => {
    const repository = repo();
    repository.findByUserAndName.mockResolvedValue(null);
    await createHouse(
      { name: '  Porto ', address: '  ' },
      'user-1',
      repository as never,
    );
    expect(repository.findByUserAndName).toHaveBeenCalledWith(
      'user-1',
      'Porto',
    );
    expect(repository.create).toHaveBeenCalledWith({
      userId: 'user-1',
      name: 'Porto',
      address: null,
    });
  });

  it('recusa um nome repetido e um nome em branco', async () => {
    const repository = repo();
    repository.findByUserAndName.mockResolvedValue(house());
    await expect(
      createHouse({ name: 'Lisboa' }, 'user-1', repository as never),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      createHouse({ name: '   ' }, 'user-1', repository as never),
    ).rejects.toThrow('Dá um nome à casa.');
  });

  it('edita só a do utilizador e deixa ficar o mesmo nome', async () => {
    const repository = repo();
    repository.findById.mockResolvedValue(house({ userId: 'outro' }));
    await expect(
      updateHouse('house-1', { name: 'X' }, 'user-1', repository as never),
    ).rejects.toBeInstanceOf(NotFoundException);

    repository.findById.mockResolvedValue(house());
    repository.findByUserAndName.mockResolvedValue(house());
    await updateHouse(
      'house-1',
      { name: 'Lisboa', address: 'Rua A, 1' },
      'user-1',
      repository as never,
    );
    expect(repository.update).toHaveBeenCalledWith('house-1', {
      name: 'Lisboa',
      address: 'Rua A, 1',
    });
  });

  it('não deixa renomear para o nome de outra casa', async () => {
    const repository = repo();
    repository.findById.mockResolvedValue(house());
    repository.findByUserAndName.mockResolvedValue(house({ id: 'house-2' }));
    await expect(
      updateHouse('house-1', { name: 'Lisboa' }, 'user-1', repository as never),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('apagar verifica a posse antes', async () => {
    const repository = repo();
    repository.findById.mockResolvedValue(null);
    await expect(
      deleteHouse('house-1', 'user-1', repository as never),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.delete).not.toHaveBeenCalled();

    repository.findById.mockResolvedValue(house());
    await deleteHouse('house-1', 'user-1', repository);
    expect(repository.delete).toHaveBeenCalledWith('house-1');
  });

  it('a lista leva os contadores de servidores e routers', async () => {
    const repository = repo();
    repository.findAllByUserWithCounts.mockResolvedValue([
      { ...house(), _count: { servers: 2, accounts: 1 } },
    ]);
    const [view] = await findAllHouses('user-1', repository);
    expect(view).toMatchObject({
      id: 'house-1',
      name: 'Lisboa',
      serverCount: 2,
      routerCount: 1,
    });
  });
});
