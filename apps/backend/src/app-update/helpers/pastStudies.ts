import { AppUpdate, Prisma } from 'src/generated/prisma/client/client';
import { STATUS_NAMES } from '../app-update.constants';
import { now } from './updateDates';

/** Um estudo que já foi substituído por outro (o "mais tarde" volta a estudar). */
export interface PastStudy {
  /** O período deste estudo: desde que abriu (ou do estudo anterior) até ao seguinte. */
  from: string;
  to: string;
  studiedAt: string | null;
  summary: string | null;
  risk: string | null;
  recommendation: string | null;
  question: string | null;
  study: string | null;
  /** Como acabou (o estado antes de voltar ao estudo, ex.: "Recheck later"). */
  decision: string;
}

const STUDY_MAX = 20_000;
const MAX_STUDIES = 10;

export const pastStudiesOf = (update: AppUpdate): PastStudy[] =>
  (update.pastStudies as unknown as PastStudy[] | null) ?? [];

/** Onde começa o estudo de agora: no fim do anterior, ou quando a atualização abriu. */
export const currentStudyFrom = (update: AppUpdate) => {
  const past = pastStudiesOf(update);
  return past.length ? new Date(past[past.length - 1].to) : update.createdAt;
};

/**
 * Ao voltar ao estudo: o estudo de agora passa para os anteriores e os campos dele
 * esvaziam-se (o estudo novo escreve-os outra vez). Sem estudo feito não muda nada.
 */
export function archiveStudy(
  update: AppUpdate,
): Prisma.AppUpdateUncheckedUpdateInput {
  if (!update.studiedAt) return {};
  const entry: PastStudy = {
    from: currentStudyFrom(update).toISOString(),
    to: now().toISOString(),
    studiedAt: update.studiedAt.toISOString(),
    summary: update.summary,
    risk: update.risk,
    recommendation: update.recommendation,
    question: update.question,
    study: update.study ? update.study.slice(0, STUDY_MAX) : null,
    decision: STATUS_NAMES[update.status],
  };
  return {
    pastStudies: [...pastStudiesOf(update), entry].slice(
      -MAX_STUDIES,
    ) as unknown as Prisma.InputJsonValue,
    summary: null,
    study: null,
    risk: null,
    recommendation: null,
    reasonsFor: [],
    reasonsAgainst: [],
  };
}
