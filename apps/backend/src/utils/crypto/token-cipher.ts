import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
// O tag do GCM tem sempre 16 bytes: um tag mais curto facilitaria forjar valores.
const AUTH_TAG_LENGTH = 16;

/** Uma chave base64 de 32 bytes do ambiente. */
function readKey(name: string): Buffer | null {
  const key = process.env[name];
  if (!key) return null;
  const buffer = Buffer.from(key, 'base64');
  if (buffer.length !== 32) {
    throw new Error(
      `${name} tem de ser uma chave base64 de 32 bytes (256 bits)`,
    );
  }
  return buffer;
}

function getKey(): Buffer {
  const key = readKey('TOKEN_ENCRYPTION_KEY');
  if (!key) throw new Error('TOKEN_ENCRYPTION_KEY não está definida');
  return key;
}

export function encryptToken(plainText: string): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv, {
    authTagLength: AUTH_TAG_LENGTH,
  });

  const encrypted = Buffer.concat([
    cipher.update(plainText, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [iv, authTag, encrypted]
    .map((part) => part.toString('base64'))
    .join('.');
}

function decryptWith(key: Buffer, cipherText: string): string {
  const [ivPart, authTagPart, encryptedPart] = cipherText.split('.');
  if (!ivPart || !authTagPart || !encryptedPart) {
    throw new Error('Formato de token cifrado inválido');
  }

  const authTag = Buffer.from(authTagPart, 'base64');
  if (authTag.length !== AUTH_TAG_LENGTH) {
    throw new Error('Formato de token cifrado inválido');
  }

  const decipher = createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(ivPart, 'base64'),
    { authTagLength: AUTH_TAG_LENGTH },
  );
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedPart, 'base64')),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}

/**
 * Decifra com a TOKEN_ENCRYPTION_KEY e, se falhar, com a TOKEN_ENCRYPTION_KEY_PREVIOUS
 * (rotação: a chave nova cifra tudo o que se grava a partir daí, e os valores antigos
 * continuam a ler-se com a anterior até serem gravados de novo).
 */
export function decryptToken(cipherText: string): string {
  try {
    return decryptWith(getKey(), cipherText);
  } catch (error) {
    const previous = readKey('TOKEN_ENCRYPTION_KEY_PREVIOUS');
    if (!previous) throw error;
    return decryptWith(previous, cipherText);
  }
}
