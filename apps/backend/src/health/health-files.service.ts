import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { PrismaService } from 'src/prisma/prisma.service';
import { HealthFile } from 'src/generated/prisma/client/client';
import { dateOnly } from './helpers/dateOnly';
import { dayOf } from './helpers/dayOf';

/** A que se liga um ficheiro: um exame, uma dose de vacina, um episódio ou um problema. */
export type HealthFileOwner = 'exam' | 'vaccine' | 'illness' | 'condition';

export interface UploadedHealthFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

const IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/pdf': 'pdf',
};
const MAX_BYTES = 25 * 1024 * 1024;

export const toHealthFileView = (file: HealthFile) => ({
  id: file.id,
  mime: file.mime,
  size: file.size,
  originalName: file.originalName,
  caption: file.caption,
  takenOn: dayOf(file.takenOn),
  hasThumb: Boolean(file.thumbPath),
  createdAt: file.createdAt,
});

/**
 * Os ficheiros da Saúde (imagens de exames, fotos do boletim, PDFs) ficam numa
 * pasta do servidor — HEALTH_FILES_DIR, ou ~/.myhomelab/health-files — e não
 * na base: só o caminho relativo vai para a tabela. A miniatura vem do browser
 * (é ele que a faz) para não precisar de bibliotecas de imagem no servidor.
 */
@Injectable()
export class HealthFilesService {
  private readonly logger = new Logger(HealthFilesService.name);
  private readonly root = resolve(
    process.env.HEALTH_FILES_DIR ||
      join(homedir(), '.myhomelab', 'health-files'),
  );

  constructor(private readonly prisma: PrismaService) {}

  async upload(
    userId: string,
    owner: HealthFileOwner,
    ownerId: string,
    file?: UploadedHealthFile,
    thumb?: UploadedHealthFile,
    meta: { caption?: string; takenOn?: string } = {},
  ) {
    await this.checkOwner(userId, owner, ownerId);
    const extension = file && IMAGE_TYPES[file.mimetype];
    if (!file?.buffer?.length || !extension) {
      throw new BadRequestException({
        code: 'HEALTH_FILE_TYPE',
        message: 'Escolhe uma imagem (JPG, PNG, WebP, HEIC) ou um PDF.',
      });
    }
    if (file.size > MAX_BYTES) {
      throw new BadRequestException({
        code: 'HEALTH_FILE_SIZE',
        message: 'O ficheiro passa dos 25 MB.',
      });
    }
    const id = randomUUID();
    const path = `${userId}/${id}.${extension}`;
    await this.write(path, file.buffer);
    let thumbPath: string | null = null;
    if (
      thumb?.buffer?.length &&
      /^image\/(jpeg|webp|png)$/.test(thumb.mimetype)
    ) {
      thumbPath = `${userId}/${id}.thumb.${IMAGE_TYPES[thumb.mimetype]}`;
      await this.write(thumbPath, thumb.buffer);
    }
    const created = await this.prisma.healthFile.create({
      data: {
        id,
        userId,
        path,
        thumbPath,
        mime: file.mimetype,
        size: file.size,
        originalName: file.originalname?.slice(0, 200) || null,
        caption: meta.caption?.trim().slice(0, 300) || null,
        takenOn: dateOnly(meta.takenOn),
        [`${owner}Id`]: ownerId,
      },
    });
    return toHealthFileView(created);
  }

  async list(userId: string, owner: HealthFileOwner, ownerId: string) {
    const files = await this.prisma.healthFile.findMany({
      where: { userId, [`${owner}Id`]: ownerId },
      orderBy: [{ takenOn: 'desc' }, { createdAt: 'desc' }],
    });
    return files.map(toHealthFileView);
  }

  async read(userId: string, id: string, thumb = false) {
    const file = await this.prisma.healthFile.findFirst({
      where: { id, userId },
    });
    if (!file) throw new NotFoundException('Ficheiro não encontrado');
    const path = thumb && file.thumbPath ? file.thumbPath : file.path;
    try {
      return {
        buffer: await readFile(this.safePath(path)),
        mime: thumb && file.thumbPath ? 'image/jpeg' : file.mime,
        name: file.originalName ?? `${file.id}`,
      };
    } catch {
      throw new NotFoundException('O ficheiro já não está no servidor');
    }
  }

  async update(
    userId: string,
    id: string,
    meta: { caption?: string | null; takenOn?: string | null },
  ) {
    const file = await this.prisma.healthFile.findFirst({
      where: { id, userId },
    });
    if (!file) throw new NotFoundException('Ficheiro não encontrado');
    const updated = await this.prisma.healthFile.update({
      where: { id },
      data: {
        ...(meta.caption !== undefined && {
          caption: meta.caption?.trim().slice(0, 300) || null,
        }),
        ...(meta.takenOn !== undefined && { takenOn: dateOnly(meta.takenOn) }),
      },
    });
    return toHealthFileView(updated);
  }

  async remove(userId: string, id: string) {
    const file = await this.prisma.healthFile.findFirst({
      where: { id, userId },
    });
    if (!file) throw new NotFoundException('Ficheiro não encontrado');
    await this.prisma.healthFile.delete({ where: { id } });
    await this.unlinkQuietly([file.path, file.thumbPath]);
    return { deleted: true };
  }

  /**
   * Antes de apagar o dono (exame, dose, episódio, problema): apaga do disco os
   * ficheiros dele (a base apaga as linhas em cascata).
   */
  async removeOwned(userId: string, owner: HealthFileOwner, ownerId: string) {
    const files = await this.prisma.healthFile.findMany({
      where: { userId, [`${owner}Id`]: ownerId },
      select: { path: true, thumbPath: true },
    });
    await this.unlinkQuietly(
      files.flatMap((file) => [file.path, file.thumbPath]),
    );
  }

  private async checkOwner(
    userId: string,
    owner: HealthFileOwner,
    ownerId: string,
  ) {
    const where = { id: ownerId, userId };
    const select = { id: true };
    const found =
      owner === 'exam'
        ? await this.prisma.medicalExam.findFirst({ where, select })
        : owner === 'vaccine'
          ? await this.prisma.vaccine.findFirst({ where, select })
          : owner === 'illness'
            ? await this.prisma.illnessEpisode.findFirst({ where, select })
            : await this.prisma.healthCondition.findFirst({ where, select });
    if (!found) throw new NotFoundException('Registo não encontrado');
  }

  private async write(path: string, buffer: Buffer) {
    const full = this.safePath(path);
    await mkdir(dirname(full), { recursive: true, mode: 0o700 });
    await writeFile(full, buffer, { mode: 0o600 });
  }

  /** Nunca sai da pasta dos ficheiros (o caminho vem da base, mas mais vale). */
  private safePath(path: string) {
    const full = resolve(this.root, path);
    if (!full.startsWith(this.root + sep)) {
      throw new NotFoundException('Ficheiro não encontrado');
    }
    return full;
  }

  private async unlinkQuietly(paths: (string | null)[]) {
    for (const path of paths) {
      if (!path) continue;
      await unlink(this.safePath(path)).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code !== 'ENOENT')
            this.logger.warn(`Não apaguei ${path}: ${error.message}`);
        },
      );
    }
  }
}
