import { BadRequestException } from '@nestjs/common';
import { driveFileId } from '../drive.client';

/**
 * O id do que se vai ligar: o fileId (o explorador do site) ou o link/id colado
 * (o assistente e outros clientes). Um dos dois tem de vir.
 */
export function driveLinkTarget(input: {
  fileId?: string;
  target?: string;
}): string {
  const id = input.fileId?.trim() || driveFileId(input.target ?? '');
  if (!id) {
    throw new BadRequestException(
      'Diz o que ligar: o ficheiro ou a pasta do Drive.',
    );
  }
  return id;
}
