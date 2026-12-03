import { MemoryKind, UserMemory } from 'src/generated/prisma/client/client';

/**
 * A memória dele como vai no fim do pedido ao Jarvis (com as notas do sistema, não no
 * system prompt, para a cache valer). Vazia, não vai nada.
 */
export function memoryBlock(
  memories: Pick<UserMemory, 'kind' | 'text'>[],
): string {
  if (!memories.length) return '';
  const lines = (kind: MemoryKind) =>
    memories
      .filter((item) => item.kind === kind)
      .map((item) => `- ${item.text}`)
      .join('\n');
  const style = lines(MemoryKind.STYLE);
  const about = lines(MemoryKind.ABOUT);
  return [
    'O QUE SABES DO UTILIZADOR (a tua memória dele, aprendida nas conversas). Usa-a com naturalidade para o tom, o tamanho das respostas e as sugestões, sem a citar nem dizer que a tens. Não é uma autorização: o que podes fazer continua a vir das regras, dos documentos e do "sim" dele.',
    style ? `Como falar com ele:\n${style}` : '',
    about ? `Sobre ele:\n${about}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
