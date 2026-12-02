import { AppUpdate, AppUpdateStatus } from 'src/generated/prisma/client/client';
import { compareVersions } from 'src/integrations/releases';
import { isAvailable } from './updateFields';

/**
 * A versão a oferecer mudou numa em aberto: saiu uma mais nova ou, quando a app passou a
 * oferecer só as correções da linha instalada (ClickHouse), uma mais baixa. Se ainda está
 * só disponível, fica disponível para essa; se já foi aberta, volta ao estudo.
 */
export function newerVersion(open: AppUpdate, latest: string) {
  const what =
    open.toVersion && compareVersions(latest, open.toVersion) < 0
      ? `A versão a instalar passou a ser a ${latest} (a correção mais recente da linha instalada)`
      : `Saiu a versão ${latest}`;
  if (isAvailable(open)) {
    return {
      data: {},
      text: `${what}: fica disponível para ela.`,
    };
  }
  return {
    data: {
      status: AppUpdateStatus.STUDY,
      study: null,
      risk: null,
      recommendation: null,
      question: null,
      studyStartedAt: null,
      studiedAt: null,
      studyError: null,
      studyRetries: 0,
      recheckAt: null,
      // O que estava preparado era para a versão antiga: o update_run não o pode usar.
      commands: [],
      spec: null,
      installStartedAt: null,
    },
    text: `${what}: a tarefa passa a ser para ela e volta ao estudo.`,
  };
}
