import { NotFoundException } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';

export interface HealthLinks {
  conditionId?: string | null;
  illnessId?: string | null;
  appointmentId?: string | null;
}

/**
 * Confirma que as ligações (problema, episódio de doença, consulta) são do
 * utilizador antes de as gravar; devolve-as normalizadas (null = sem ligação,
 * undefined = não mexer).
 */
export async function ownedLinks(
  prisma: PrismaService,
  userId: string,
  links: HealthLinks,
) {
  const check = async (
    id: string | null | undefined,
    find: (id: string) => Promise<unknown>,
    message: string,
  ) => {
    if (!id) return id === undefined ? undefined : null;
    if (!(await find(id))) throw new NotFoundException(message);
    return id;
  };
  const select = { id: true };
  return {
    conditionId: await check(
      links.conditionId,
      (id) =>
        prisma.healthCondition.findFirst({ where: { id, userId }, select }),
      'Problema não encontrado',
    ),
    illnessId: await check(
      links.illnessId,
      (id) =>
        prisma.illnessEpisode.findFirst({ where: { id, userId }, select }),
      'Episódio não encontrado',
    ),
    appointmentId: await check(
      links.appointmentId,
      (id) =>
        prisma.medicalAppointment.findFirst({ where: { id, userId }, select }),
      'Consulta não encontrada',
    ),
  };
}
