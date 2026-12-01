import { ConflictException } from '@nestjs/common';
import { HouseRepository } from '../repositories/house-repository';
import { CreateHouseDto } from '../dto/create-house.dto';
import { normalizeHouseInput } from './normalizeHouseInput';

export async function createHouse(
  dto: CreateHouseDto,
  userId: string,
  repository: Pick<HouseRepository, 'findByUserAndName' | 'create'>,
) {
  const { name, address } = normalizeHouseInput(dto);
  const exists = await repository.findByUserAndName(userId, name!);
  if (exists)
    throw new ConflictException(
      'Já tens uma casa com esse nome. Escolhe outro.',
    );

  return repository.create({ userId, name: name!, address: address ?? null });
}
