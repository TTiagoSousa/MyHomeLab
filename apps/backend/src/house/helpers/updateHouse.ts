import { ConflictException } from '@nestjs/common';
import { HouseRepository } from '../repositories/house-repository';
import { UpdateHouseDto } from '../dto/update-house.dto';
import { findHouse } from './findHouse';
import { normalizeHouseInput } from './normalizeHouseInput';

export async function updateHouse(
  id: string,
  dto: UpdateHouseDto,
  userId: string,
  repository: Pick<
    HouseRepository,
    'findById' | 'findByUserAndName' | 'update'
  >,
) {
  await findHouse(id, userId, repository);
  const data = normalizeHouseInput(dto);

  if (data.name) {
    const exists = await repository.findByUserAndName(userId, data.name);
    if (exists && exists.id !== id)
      throw new ConflictException(
        'Já tens uma casa com esse nome. Escolhe outro.',
      );
  }

  return repository.update(id, data);
}
