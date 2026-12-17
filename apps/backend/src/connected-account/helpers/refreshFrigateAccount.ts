import { BadRequestException } from '@nestjs/common';
import { PrismaConnectedAccountRepository } from '../repositories/prisma/prisma-connected-account-repository';
import { ConnectionProvider } from 'src/generated/prisma/client/client';
import { createFrigateClient } from 'src/frigate/frigate.client';
import { findConnectedAccount } from './findConnectedAccount';

/** O Frigate visto agora: as câmaras (e os FPS de cada uma), os detetores e o tempo ligado. */
export async function refreshFrigateAccount(
  id: string,
  userId: string,
  repository: PrismaConnectedAccountRepository,
) {
  const account = await findConnectedAccount(id, userId, repository);
  if (account.provider !== ConnectionProvider.FRIGATE) {
    throw new BadRequestException('Esta conta não é um Frigate');
  }
  if (!account.baseUrl) {
    throw new BadRequestException(
      'O Frigate não tem endereço. Liga-o outra vez.',
    );
  }
  try {
    const stats = await createFrigateClient({
      baseUrl: account.baseUrl,
      username: account.username,
      password: account.accessToken,
    }).stats();
    const cameras = Object.entries(stats.cameras ?? {}).map(
      ([name, camera]) => ({
        name,
        fps: camera.camera_fps ?? 0,
        detectionFps: camera.detection_fps ?? 0,
      }),
    );
    const detectors = Object.entries(stats.detectors ?? {}).map(
      ([name, detector]) => ({
        name,
        inferenceMs: detector.inference_speed ?? null,
      }),
    );
    return {
      account,
      cameras,
      detectors,
      uptimeSeconds: stats.service?.uptime ?? null,
    };
  } catch (error) {
    throw new BadRequestException(
      `O Frigate não respondeu: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
