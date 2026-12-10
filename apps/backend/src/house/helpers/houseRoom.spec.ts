import { ConflictException, NotFoundException } from '@nestjs/common';
import { createHouseRoom } from './createHouseRoom';
import { updateHouseRoom } from './updateHouseRoom';
import { deleteHouseRoom } from './deleteHouseRoom';
import { resolveRoomId } from './resolveRoomId';

const HOUSES: Record<string, { id: string; userId: string }> = {
  'house-1': { id: 'house-1', userId: 'user-1' },
  'house-2': { id: 'house-2', userId: 'outro' },
};
const ROOMS: Record<string, { id: string; houseId: string; name: string }> = {
  'room-1': { id: 'room-1', houseId: 'house-1', name: 'Sala' },
  'room-2': { id: 'room-2', houseId: 'house-1', name: 'Escritório' },
};

const repo = () => ({
  findById: jest.fn((id: string) => Promise.resolve(HOUSES[id] ?? null)),
  findRoomById: jest.fn((id: string) => Promise.resolve(ROOMS[id] ?? null)),
  findRoomByName: jest.fn((houseId: string, name: string) =>
    Promise.resolve(
      Object.values(ROOMS).find(
        (room) => room.houseId === houseId && room.name === name,
      ) ?? null,
    ),
  ),
  createRoom: jest.fn((data: object) =>
    Promise.resolve({ id: 'new', ...data }),
  ),
  updateRoom: jest.fn((id: string, data: object) =>
    Promise.resolve({ id, ...data }),
  ),
  deleteRoom: jest.fn(() => Promise.resolve()),
});

describe('divisões', () => {
  it('cria com o nome sem espaços, só numa casa do utilizador', async () => {
    const repository = repo();
    await createHouseRoom(
      'house-1',
      '  Garagem ',
      'user-1',
      repository as never,
    );
    expect(repository.createRoom).toHaveBeenCalledWith({
      houseId: 'house-1',
      name: 'Garagem',
    });
    await expect(
      createHouseRoom('house-2', 'Garagem', 'user-1', repository as never),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('recusa um nome repetido na mesma casa', async () => {
    await expect(
      createHouseRoom('house-1', 'Sala', 'user-1', repo() as never),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      updateHouseRoom('house-1', 'room-2', 'Sala', 'user-1', repo() as never),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('só apaga uma divisão dessa casa', async () => {
    const repository = repo();
    await expect(
      deleteHouseRoom('house-2', 'room-1', 'user-1', repository as never),
    ).rejects.toBeInstanceOf(NotFoundException);
    await deleteHouseRoom('house-1', 'room-1', 'user-1', repository as never);
    expect(repository.deleteRoom).toHaveBeenCalledWith('room-1');
  });

  it('a divisão de um servidor ou router segue a casa', async () => {
    const find = (id: string) => Promise.resolve(ROOMS[id] ?? null);
    await expect(
      resolveRoomId(
        { roomId: undefined, houseId: 'house-1', houseChanged: false },
        find,
      ),
    ).resolves.toBeUndefined();
    await expect(
      resolveRoomId(
        { roomId: undefined, houseId: 'house-2', houseChanged: true },
        find,
      ),
    ).resolves.toBeNull();
    await expect(
      resolveRoomId(
        { roomId: 'room-1', houseId: 'house-1', houseChanged: false },
        find,
      ),
    ).resolves.toBe('room-1');
    await expect(
      resolveRoomId(
        { roomId: 'room-1', houseId: null, houseChanged: false },
        find,
      ),
    ).rejects.toThrow('Essa divisão não é dessa casa.');
  });
});
