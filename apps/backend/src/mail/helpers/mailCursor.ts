/**
 * Onde vai cada conta na lista: a página do Gmail em que está (o pageToken, null na
 * primeira) e quantas dessa página já foram mostradas, ou "done" quando acabou.
 */
export type MailCursor = Record<
  string,
  { token: string | null; skip: number } | 'done'
>;

/** O cursor como texto para a URL (base64url de JSON); null quando todas acabaram. */
export const mailCursor = {
  encode(cursor: MailCursor): string | null {
    if (Object.values(cursor).every((value) => value === 'done')) return null;
    return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
  },
  decode(value: string | undefined | null): MailCursor | null {
    if (!value) return null;
    try {
      const parsed = JSON.parse(
        Buffer.from(value, 'base64url').toString('utf8'),
      ) as unknown;
      return parsed && typeof parsed === 'object'
        ? (parsed as MailCursor)
        : null;
    } catch {
      return null;
    }
  },
};
