import { BadRequestException } from '@nestjs/common';

/**
 * A divisão a gravar num servidor ou num router, tendo em conta a casa com que fica:
 * - roomId string: tem de ser uma divisão dessa casa;
 * - roomId null: tira a divisão;
 * - roomId undefined: se a casa mudou, a divisão antiga deixa de valer (null); senão não mexe.
 */
export async function resolveRoomId(
  input: {
    roomId: string | null | undefined;
    houseId: string | null;
    houseChanged: boolean;
  },
  findRoom: (id: string) => Promise<{ houseId: string } | null>,
): Promise<string | null | undefined> {
  if (input.roomId === undefined) return input.houseChanged ? null : undefined;
  if (input.roomId === null) return null;
  const room = await findRoom(input.roomId);
  if (!room || !input.houseId || room.houseId !== input.houseId)
    throw new BadRequestException('Essa divisão não é dessa casa.');
  return input.roomId;
}
