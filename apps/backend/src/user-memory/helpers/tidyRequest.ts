import { UserMemory } from 'src/generated/prisma/client/client';
import { knownMemories } from './learnRequest';

export const TIDY_PROMPT =
  'És a memória de um assistente pessoal (o Jarvis, de um home lab) e estás a arrumá-la, como uma vez por semana. ' +
  'Junta as que dizem o mesmo (atualiza uma com a frase que junta as duas e remove a outra), corrige as que se contradizem (fica a mais recente, pela ordem da lista), e remove as que deixaram de ser úteis: pedidos do momento, estados que mudam, coisas vagas. ' +
  'Não inventes nada de novo e não mudes o sentido. As marcadas "user" foram escritas por ele: nunca as removas nem as mudes. ' +
  'Mantém o "how" de cada uma ("said" ou "inferred"); ao juntar uma "said" com uma "inferred", fica "said". Frases curtas em português europeu, na terceira pessoa. ' +
  'Se já está arrumada, devolve listas vazias. ' +
  'Responde só com JSON, sem mais nada: {"update": [{"id": "<id>", "how": "said"|"inferred", "text": "..."}], "remove": ["<id>"]}';

/** O pedido da arrumação: a memória toda, da mais antiga para a mais recente. */
export function tidyRequest(
  memories: Pick<UserMemory, 'id' | 'kind' | 'text' | 'source' | 'updatedAt'>[],
): string {
  const ordered = [...memories].sort(
    (a, b) => a.updatedAt.getTime() - b.updatedAt.getTime(),
  );
  return `A MEMÓRIA (da mais antiga para a mais recente):\n${knownMemories(ordered)}`;
}
