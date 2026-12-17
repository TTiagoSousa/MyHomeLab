import { GmailHeader } from '../gmail/mailbox.client';

/** O valor de um cabeçalho (sem ligar a maiúsculas); vazio quando não há. */
export function mailHeader(
  headers: GmailHeader[] | undefined,
  name: string,
): string {
  const wanted = name.toLowerCase();
  return (
    headers?.find((header) => header.name.toLowerCase() === wanted)?.value ?? ''
  );
}
