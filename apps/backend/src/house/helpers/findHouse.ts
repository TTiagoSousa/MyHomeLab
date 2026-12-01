import { NotFoundException } from '@nestjs/common';
import { HouseRepository } from '../repositories/house-repository';

export async function findHouse(
  id: string,
  userId: string,
  repository: Pick<HouseRepository, 'findById'>,
) {
  const house = await repository.findById(id);
  if (!house || house.userId !== userId)
    throw new NotFoundException('Casa não encontrada');
  return house;
}
