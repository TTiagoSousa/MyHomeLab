import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { AiCredentialService } from 'src/ai-credential/ai-credential.service';
import { aiFailure } from 'src/ai-credential/ai-providers';
import { LabResult } from 'src/generated/prisma/client/client';
import { SaveLabReportDto } from './dto/save-lab-report.dto';
import { extractLabReport } from './labs/extractLabReport';
import { LAB_ANALYTES, resolveAnalyteKey } from './labs/labAnalytes';
import { labFlag } from './labs/labFlag';
import { explainLabParameters } from './labs/explainLabParameters';
import { ownedLinks } from './helpers/ownedLinks';

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

/** A referência escrita a partir dos limites, quando só vieram os números. */
const referenceText = (low: number | null, high: number | null) => {
  if (low != null && high != null) return `${low}-${high}`;
  if (high != null) return `<${high}`;
  if (low != null) return `>${low}`;
  return null;
};

/** O resultado como sai para o browser: sem o utilizador nem o relatório. */
const toResultView = (result: LabResult) => ({
  key: result.key,
  name: result.name,
  section: result.section,
  group: result.group,
  value: result.value,
  valueText: result.valueText,
  unit: result.unit,
  refLow: result.refLow,
  refHigh: result.refHigh,
  refText: result.refText,
  flag: result.flag,
});

/**
 * As análises clínicas. Um PDF é lido pelo Claude (com a chave do utilizador)
 * e devolvido como rascunho; só se guarda depois de o utilizador o rever. Cada
 * parâmetro fica numa linha, com a chave normalizada que junta o histórico.
 */
@Injectable()
export class LabsService {
  private readonly logger = new Logger(LabsService.name);
  // uma explicação de cada vez: dois pedidos seguidos não pagam a mesma IA duas vezes
  private explaining = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly aiCredentials: AiCredentialService,
  ) {}

  /** Lê um PDF e devolve os resultados para rever. Não guarda nada. */
  async extract(userId: string, file?: { buffer: Buffer; mimetype: string }) {
    if (!file?.buffer?.length || !/pdf/i.test(file.mimetype)) {
      throw new BadRequestException({
        code: 'HEALTH_LAB_NOT_PDF',
        message: 'Escolhe um ficheiro PDF com as análises.',
      });
    }
    const ai = await this.aiCredentials.requireClient(userId);
    try {
      const report = await extractLabReport(ai, file.buffer);
      if (!report.results.length) {
        throw new BadRequestException({
          code: 'HEALTH_LAB_EMPTY',
          message: 'Não encontrei resultados de análises neste PDF.',
        });
      }
      return report;
    } catch (error) {
      throw aiFailure(error) ?? error;
    }
  }

  async create(userId: string, dto: SaveLabReportDto) {
    const report = await this.prisma.labReport.create({
      data: {
        userId,
        ...this.reportData(dto),
        conditionId: (
          await ownedLinks(this.prisma, userId, {
            conditionId: dto.conditionId,
          })
        ).conditionId,
        results: { create: this.resultsData(userId, dto) },
      },
    });
    this.explainInBackground(userId);
    return { id: report.id };
  }

  /** Muda um relatório; os resultados são substituídos pelos do formulário. */
  async update(userId: string, id: string, dto: SaveLabReportDto) {
    await this.findOwned(userId, id);
    await this.prisma.labReport.update({
      where: { id },
      data: {
        ...this.reportData(dto),
        conditionId: (
          await ownedLinks(this.prisma, userId, {
            conditionId: dto.conditionId,
          })
        ).conditionId,
        results: { deleteMany: {}, create: this.resultsData(userId, dto) },
      },
    });
    this.explainInBackground(userId);
    return { id };
  }

  async remove(userId: string, id: string) {
    await this.findOwned(userId, id);
    await this.prisma.labReport.delete({ where: { id } });
    return { deleted: true };
  }

  /** Guarda o PDF original junto do relatório. */
  async attachPdf(
    userId: string,
    id: string,
    file?: { buffer: Buffer; mimetype: string; originalname: string },
  ) {
    await this.findOwned(userId, id);
    if (!file?.buffer?.length || !/pdf/i.test(file.mimetype)) {
      throw new BadRequestException({
        code: 'HEALTH_LAB_NOT_PDF',
        message: 'Escolhe um ficheiro PDF com as análises.',
      });
    }
    await this.prisma.labReport.update({
      where: { id },
      data: {
        pdf: new Uint8Array(file.buffer),
        fileName: file.originalname.slice(0, 200),
      },
    });
    return { attached: true };
  }

  async pdf(userId: string, id: string) {
    const report = await this.prisma.labReport.findFirst({
      where: { id, userId },
      select: { pdf: true, fileName: true },
    });
    if (!report?.pdf) throw new NotFoundException('Este relatório não tem PDF');
    return {
      buffer: Buffer.from(report.pdf),
      fileName: report.fileName ?? 'analises.pdf',
    };
  }

  /** Os relatórios, do mais recente para o mais antigo, com quantos valores estão fora. */
  async reports(userId: string) {
    const reports = await this.prisma.labReport.findMany({
      where: { userId },
      orderBy: { collectedAt: 'desc' },
      select: {
        id: true,
        collectedAt: true,
        lab: true,
        source: true,
        fileName: true,
        notes: true,
        conditionId: true,
        condition: { select: { name: true } },
        results: { select: { flag: true } },
      },
    });
    return reports.map(({ results, collectedAt, condition, ...report }) => ({
      ...report,
      conditionName: condition?.name ?? null,
      collectedAt: dayOf(collectedAt),
      hasPdf: report.fileName != null,
      results: results.length,
      outOfRange: results.filter((result) => result.flag).length,
    }));
  }

  async report(userId: string, id: string) {
    const report = await this.prisma.labReport.findFirst({
      where: { id, userId },
      include: { results: { orderBy: { position: 'asc' } } },
    });
    if (!report) throw new NotFoundException('Relatório não encontrado');
    return {
      id: report.id,
      collectedAt: dayOf(report.collectedAt),
      lab: report.lab,
      source: report.source,
      notes: report.notes,
      conditionId: report.conditionId,
      fileName: report.fileName,
      hasPdf: report.fileName != null,
      results: report.results.map(toResultView),
    };
  }

  /**
   * Cada parâmetro com o valor mais recente, quantas vezes foi medido e se o
   * último está fora da referência. É a vista "parâmetros" da página.
   */
  async parameters(userId: string) {
    const results = await this.prisma.labResult.findMany({
      where: { userId },
      include: { report: { select: { id: true, collectedAt: true } } },
    });
    // Por chave, do mais recente para o mais antigo: o primeiro é o valor
    // atual e o segundo serve para a variação desde a análise anterior.
    const byKey = new Map<string, (typeof results)[number][]>();
    for (const result of results) {
      byKey.set(result.key, [...(byKey.get(result.key) ?? []), result]);
    }
    const infos = await this.infos([...byKey.keys()]);
    if (infos.size < byKey.size) this.explainInBackground(userId);
    return [...byKey.values()]
      .map((history) => {
        history.sort(
          (a, b) =>
            b.report.collectedAt.getTime() - a.report.collectedAt.getTime(),
        );
        const [result, previous] = history;
        return {
          ...toResultView(result),
          reportId: result.report.id,
          date: dayOf(result.report.collectedAt),
          count: history.length,
          info: infos.get(result.key) ?? null,
          previousValue: previous?.value ?? null,
          previousDate: previous ? dayOf(previous.report.collectedAt) : null,
        };
      })
      .sort(
        (a, b) =>
          (a.section ?? '').localeCompare(b.section ?? '') ||
          (a.group ?? '').localeCompare(b.group ?? '') ||
          a.name.localeCompare(b.name),
      );
  }

  /** O histórico de um parâmetro, do mais antigo para o mais recente. */
  async parameter(userId: string, key: string) {
    const results = await this.prisma.labResult.findMany({
      where: { userId, key },
      include: {
        report: { select: { id: true, collectedAt: true, lab: true } },
      },
    });
    if (!results.length)
      throw new NotFoundException('Parâmetro sem resultados');
    return results
      .sort(
        (a, b) =>
          a.report.collectedAt.getTime() - b.report.collectedAt.getTime(),
      )
      .map((result) => ({
        ...toResultView(result),
        reportId: result.report.id,
        date: dayOf(result.report.collectedAt),
        lab: result.report.lab,
      }));
  }

  /**
   * A tabela da página: as análises em colunas (da mais recente para a mais antiga) e
   * os parâmetros em linhas, por grupo. O grupo e a referência são os da análise mais
   * recente do parâmetro; um grupo novo num relatório aparece sozinho.
   */
  async table(userId: string) {
    const reports = await this.prisma.labReport.findMany({
      where: { userId },
      orderBy: { collectedAt: 'desc' },
      select: {
        id: true,
        collectedAt: true,
        lab: true,
        results: { orderBy: { position: 'asc' } },
      },
    });
    const rows = new Map<
      string,
      {
        key: string;
        name: string;
        group: string;
        unit: string | null;
        refText: string | null;
        order: number;
        values: Record<
          string,
          {
            value: number | null;
            valueText: string | null;
            flag: string | null;
          }
        >;
      }
    >();
    reports.forEach((report, reportIndex) => {
      for (const result of report.results) {
        const row = rows.get(result.key) ?? {
          key: result.key,
          name: result.name,
          group: result.group || result.section || 'Outros',
          unit: result.unit,
          refText: result.refText,
          order: reportIndex * 1000 + result.position,
          values: {},
        };
        row.values[report.id] ??= {
          value: result.value,
          valueText: result.valueText,
          flag: result.flag,
        };
        rows.set(result.key, row);
      }
    });
    const infos = await this.infos([...rows.keys()]);
    if (infos.size < rows.size) this.explainInBackground(userId);
    const groups = new Map<
      string,
      { name: string; order: number; rows: unknown[] }
    >();
    for (const row of [...rows.values()].sort((a, b) => a.order - b.order)) {
      const group = groups.get(row.group) ?? {
        name: row.group,
        order: row.order,
        rows: [],
      };
      const { order: _order, group: _group, ...view } = row;
      group.rows.push({ ...view, info: infos.get(row.key) ?? null });
      groups.set(row.group, group);
    }
    return {
      reports: reports.map((report) => ({
        id: report.id,
        date: dayOf(report.collectedAt),
        lab: report.lab,
      })),
      groups: [...groups.values()]
        .sort((a, b) => a.order - b.order)
        .map(({ name, rows: groupRows }) => ({ name, rows: groupRows })),
    };
  }

  /** O catálogo das chaves normalizadas, para meter análises à mão. */
  analytes() {
    return Object.entries(LAB_ANALYTES).map(([key, name]) => ({ key, name }));
  }

  private reportData(dto: SaveLabReportDto) {
    return {
      collectedAt: new Date(`${dto.collectedAt.slice(0, 10)}T00:00:00Z`),
      lab: dto.lab?.trim() || null,
      source: dto.source,
      notes: dto.notes?.trim() || null,
    };
  }

  private resultsData(userId: string, dto: SaveLabReportDto) {
    return dto.results.map((result, position) => {
      const data = {
        userId,
        key: resolveAnalyteKey(result.key, result.name),
        name: result.name.trim(),
        section: result.section?.trim() || null,
        group: result.group?.trim() || null,
        value: result.value ?? null,
        valueText: result.valueText?.trim() || null,
        unit: result.unit?.trim() || null,
        refLow: result.refLow ?? null,
        refHigh: result.refHigh ?? null,
        refText:
          result.refText?.trim() ||
          referenceText(result.refLow ?? null, result.refHigh ?? null),
        position,
      };
      return { ...data, flag: labFlag({ ...data, flag: result.flag }) };
    });
  }

  private async infos(keys: string[]) {
    const found = await this.prisma.labParameterInfo.findMany({
      where: { key: { in: keys } },
      select: { key: true, explanation: true },
    });
    return new Map(found.map((info) => [info.key, info.explanation]));
  }

  /**
   * Escreve, em segundo plano, a explicação dos parâmetros do utilizador que ainda não
   * a têm (40 de cada vez). Sem IA configurada ou com erro fica para a próxima.
   */
  private explainInBackground(userId: string) {
    if (this.explaining) return;
    this.explaining = true;
    void this.explainMissing(userId)
      .catch((error: unknown) =>
        this.logger.warn(
          `Sem explicação dos parâmetros: ${error instanceof Error ? error.message : String(error)}`,
        ),
      )
      .finally(() => {
        this.explaining = false;
      });
  }

  private async explainMissing(userId: string) {
    const results = await this.prisma.labResult.findMany({
      where: { userId },
      distinct: ['key'],
      select: { key: true, name: true, unit: true },
    });
    const known = await this.infos(results.map((result) => result.key));
    const missing = results
      .filter((result) => !known.has(result.key))
      .slice(0, 40);
    if (!missing.length) return;
    const ai = await this.aiCredentials.requireClient(userId);
    const explanations = await explainLabParameters(ai, missing);
    await this.prisma.labParameterInfo.createMany({
      data: missing
        .filter((result) => explanations.has(result.key))
        .map((result) => ({
          key: result.key,
          name: result.name,
          explanation: explanations.get(result.key)!,
        })),
      skipDuplicates: true,
    });
  }

  private async findOwned(userId: string, id: string) {
    const report = await this.prisma.labReport.findFirst({
      where: { id, userId },
      select: { id: true },
    });
    if (!report) throw new NotFoundException('Relatório não encontrado');
  }
}
