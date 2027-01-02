import { Prisma } from 'src/generated/prisma/client/client';

/** Os avisos que pedem uma decisão (ficam de fora do "Tirar todos"). */
const DECISION_PREFIXES = [
  'update-waiting:',
  'doc-proposal:',
  'board-question:',
  'email-rule-proposals:',
];

export const isDecision = (subject: string | null) =>
  Boolean(
    subject && DECISION_PREFIXES.some((prefix) => subject.startsWith(prefix)),
  );

/**
 * O texto de um aviso sem horas nem datas: o Ping escreve a hora a cada
 * verificação e isso não é "mudar". Os números (17 → 20 setores) contam.
 */
export const noticeText = (title: string, message: string) =>
  `${title}\n${message}`
    .replace(/\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}/g, '')
    .replace(/\d{1,2}:\d{2}(:\d{2})?/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * Foi tirado com o X e o problema continua igual: não volta a abrir. Se o texto
 * mudou, deixa de estar silenciado e abre um aviso novo.
 */
export async function stillMuted(
  tx: Prisma.TransactionClient,
  key: Prisma.NotificationWhereInput,
  input: { title: string; message: string },
): Promise<boolean> {
  const muted = await tx.notification.findFirst({
    where: { ...key, muted: true },
    orderBy: { createdAt: 'desc' },
    select: { id: true, title: true, message: true },
  });
  if (!muted) return false;
  if (
    noticeText(muted.title, muted.message) ===
    noticeText(input.title, input.message)
  )
    return true;
  await tx.notification.updateMany({
    where: { ...key, muted: true },
    data: { muted: false },
  });
  return false;
}
