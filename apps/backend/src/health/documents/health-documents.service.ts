import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { AiCredentialService } from 'src/ai-credential/ai-credential.service';
import { aiFailure } from 'src/ai-credential/ai-providers';
import { HealthDocument } from 'src/generated/prisma/client/client';
import { dayOf } from '../helpers/dayOf';
import { ownedLinks } from '../helpers/ownedLinks';
import { requireAnthropic } from '../helpers/requireAnthropic';
import { readHealthDocument } from '../ai/readHealthDocument';
import { SaveHealthDocumentDto } from './save-health-document.dto';

type UploadedDocument = {
  buffer: Buffer;
  mimetype: string;
  originalname?: string;
};

const ACCEPTED = /^(application\/pdf|image\/(jpeg|png|webp|gif))$/i;

const toView = (
  document: Omit<HealthDocument, 'file'> & {
    condition?: { name: string } | null;
  },
) => ({
  id: document.id,
  kind: document.kind,
  date: dayOf(document.date),
  title: document.title,
  issuer: document.issuer,
  summary: document.summary,
  notes: document.notes,
  conditionId: document.conditionId,
  conditionName: document.condition?.name ?? null,
  fileName: document.fileName,
  mime: document.mime,
  hasFile: document.fileName != null,
});

const LIST_SELECT = {
  id: true,
  userId: true,
  kind: true,
  date: true,
  title: true,
  issuer: true,
  summary: true,
  notes: true,
  conditionId: true,
  fileName: true,
  mime: true,
  createdAt: true,
  updatedAt: true,
  condition: { select: { name: true } },
} as const;

/**
 * Os documentos de saúde que não são análises nem exames de imagem (altas, receitas,
 * atestados…). Carregar um ficheiro passa primeiro pelo readHealthDocument, que diz
 * o que é; as análises e os exames seguem para as leituras próprias no browser.
 */
@Injectable()
export class HealthDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly aiCredentials: AiCredentialService,
  ) {}

  /** Lê o ficheiro e devolve o que é e um rascunho. Não guarda nada. */
  async read(userId: string, file?: UploadedDocument) {
    this.checkFile(file);
    const conditions = await this.prisma.healthCondition.findMany({
      where: { userId },
      select: { id: true, name: true },
    });
    const ai = await requireAnthropic(this.aiCredentials, userId);
    try {
      return await readHealthDocument(ai, file!, conditions);
    } catch (error) {
      throw aiFailure(error) ?? error;
    }
  }

  async list(userId: string) {
    const documents = await this.prisma.healthDocument.findMany({
      where: { userId },
      orderBy: { date: 'desc' },
      select: LIST_SELECT,
    });
    return documents.map(toView);
  }

  async create(userId: string, dto: SaveHealthDocumentDto) {
    const document = await this.prisma.healthDocument.create({
      data: { userId, ...(await this.data(userId, dto)) },
      select: LIST_SELECT,
    });
    return toView(document);
  }

  async update(userId: string, id: string, dto: SaveHealthDocumentDto) {
    await this.findOwned(userId, id);
    const document = await this.prisma.healthDocument.update({
      where: { id },
      data: await this.data(userId, dto),
      select: LIST_SELECT,
    });
    return toView(document);
  }

  async remove(userId: string, id: string) {
    await this.findOwned(userId, id);
    await this.prisma.healthDocument.delete({ where: { id } });
    return { deleted: true };
  }

  async attachFile(userId: string, id: string, file?: UploadedDocument) {
    await this.findOwned(userId, id);
    this.checkFile(file);
    await this.prisma.healthDocument.update({
      where: { id },
      data: {
        file: new Uint8Array(file!.buffer),
        mime: file!.mimetype,
        fileName: (file!.originalname || 'documento').slice(0, 200),
      },
    });
    return { attached: true };
  }

  async file(userId: string, id: string) {
    const document = await this.prisma.healthDocument.findFirst({
      where: { id, userId },
      select: { file: true, fileName: true, mime: true },
    });
    if (!document?.file)
      throw new NotFoundException('Este documento não tem ficheiro');
    return {
      buffer: Buffer.from(document.file),
      fileName: document.fileName ?? 'documento',
      mime: document.mime ?? 'application/octet-stream',
    };
  }

  private async data(userId: string, dto: SaveHealthDocumentDto) {
    const { conditionId } = await ownedLinks(this.prisma, userId, {
      conditionId: dto.conditionId,
    });
    return {
      kind: dto.kind,
      date: new Date(`${dto.date.slice(0, 10)}T00:00:00Z`),
      title: dto.title.trim(),
      issuer: dto.issuer?.trim() || null,
      summary: dto.summary?.trim() || null,
      notes: dto.notes?.trim() || null,
      conditionId,
    };
  }

  private checkFile(file?: UploadedDocument) {
    if (!file?.buffer?.length || !ACCEPTED.test(file.mimetype)) {
      throw new BadRequestException({
        code: 'HEALTH_DOCUMENT_TYPE',
        message: 'Escolhe um PDF ou uma imagem (JPG, PNG ou WebP).',
      });
    }
  }

  private async findOwned(userId: string, id: string) {
    const found = await this.prisma.healthDocument.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Documento não encontrado');
  }
}
