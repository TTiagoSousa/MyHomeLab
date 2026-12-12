import { createHash } from 'crypto';

/**
 * Uma impressão curta de um segredo, para as chaves das caches de tokens em memória:
 * mudar a password (ou o client secret) muda a chave e o acesso antigo deixa de ser
 * usado. Não serve para guardar nem comparar passwords.
 */
export function secretFingerprint(secret: string): string {
  return createHash('sha256').update(secret).digest('hex').slice(0, 16);
}
