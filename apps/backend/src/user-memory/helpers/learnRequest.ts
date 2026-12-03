import { UserMemory } from 'src/generated/prisma/client/client';

export const LEARN_PROMPT =
  'És a memória de um assistente pessoal (o Jarvis, de um home lab). Lês o que o utilizador acabou de escrever, com um pouco da conversa antes, e decides o que vale a pena lembrar dele para as próximas conversas, como uma pessoa que o vai conhecendo. ' +
  'Guarda só coisas duradouras: como ele gosta que lhe falem (tom, tamanho, língua, formato, o que o irrita), preferências e hábitos, o que tem e usa (servidores, apps, casa), o trabalho, projetos e rotinas, e factos pessoais que ele próprio partilha. ' +
  'Não guardes: o pedido do momento ("atualiza o X"), estados que mudam (um disco cheio hoje), o que só está na conversa por acaso, suposições tuas, passwords, chaves, tokens ou números de contas e documentos, nem valores de saúde (ficam na área da saúde). ' +
  'Se ele pedir para lembrar algo, guarda; se pedir para esquecer, remove; se algo que sabes mudou ou ficou errado, atualiza (não dupliques). Escreve cada memória numa frase curta em português europeu, na terceira pessoa ("Prefere respostas curtas e diretas"). ' +
  'kind: "STYLE" para como falar com ele, "ABOUT" para o resto. Quase sempre não há nada novo: então devolve listas vazias. ' +
  'Responde só com JSON, sem mais nada: {"add": [{"kind": "STYLE"|"ABOUT", "text": "..."}], "update": [{"id": "<id>", "text": "..."}], "remove": ["<id>"]}';

/** O pedido ao modelo: a memória atual (com ids) e o que ele escreveu agora. */
export function learnRequest(
  memories: Pick<UserMemory, 'id' | 'kind' | 'text'>[],
  context: { role: 'user' | 'assistant'; content: string }[],
  message: string,
): string {
  const known = memories.length
    ? memories
        .map((item) => `${item.id} [${item.kind}] ${item.text}`)
        .join('\n')
    : '(vazia)';
  const before = context
    .map(
      (entry) =>
        `[${entry.role === 'user' ? 'Utilizador' : 'Jarvis'}] ${entry.content.slice(0, 1200)}`,
    )
    .join('\n\n');
  return [
    `MEMÓRIA ATUAL:\n${known}`,
    before ? `CONVERSA ANTES (só contexto):\n${before}` : '',
    `O QUE ELE ESCREVEU AGORA:\n${message.slice(0, 4000)}`,
  ]
    .filter(Boolean)
    .join('\n\n---\n\n');
}
