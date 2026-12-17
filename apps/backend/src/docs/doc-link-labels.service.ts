import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from 'src/prisma/prisma.service';
import { DocLinkType } from 'src/generated/prisma/client/client';
import { accountLinkLabel } from './docs.service';
import { instanceActive } from 'src/instance/instanceMode';

/**
 * O nome de uma ligação fica o do momento em que se ligou: de hora a hora acerta-se com
 * o de agora (o servidor ou a app mudou de nome), para os agentes e as etiquetas dos
 * documentos dizerem o nome certo.
 */
@Injectable()
export class DocLinkLabelsService {
  private readonly logger = new Logger(DocLinkLabelsService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 7 * * * *', { name: 'Nomes das ligações dos documentos' })
  async relabelAll() {
    if (!instanceActive()) return;
    try {
      const users = await this.prisma.user.findMany({ select: { id: true } });
      for (const user of users) await this.relabel(user.id);
    } catch (error) {
      this.logger.warn(
        `Nomes das ligações: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async relabel(userId: string) {
    const [servers, accounts] = await Promise.all([
      this.prisma.serverConnection.findMany({ where: { userId } }),
      this.prisma.connectedAccount.findMany({ where: { userId } }),
    ]);
    const links = [
      ...servers.map((server) => ({
        type: DocLinkType.SERVER,
        targetId: server.id,
        label: server.name,
      })),
      ...accounts.map((account) => ({
        type: DocLinkType.APP,
        targetId: account.id,
        label: accountLinkLabel(account),
      })),
    ];
    for (const link of links) {
      await this.prisma.docLink.updateMany({
        where: {
          type: link.type,
          targetId: link.targetId,
          doc: { userId },
          NOT: { label: link.label },
        },
        data: { label: link.label },
      });
    }
  }
}
