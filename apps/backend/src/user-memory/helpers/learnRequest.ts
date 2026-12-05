import { UserMemory } from 'src/generated/prisma/client/client';

export interface LearnEntry {
  role: 'user' | 'assistant';
  content: string;
}

export const LEARN_PROMPT =
  'És a memória de um assistente pessoal (o Jarvis, de um home lab). Lês as mensagens dele numa conversa com o Jarvis (só as dele: as respostas do Jarvis e o que as ferramentas trouxeram não chegam aqui, e o que ele cita ou cola de outros não é sobre ele) e decides o que vale a pena lembrar dele para as próximas conversas, como uma pessoa que o vai conhecendo. ' +
  'Guarda só coisas duradouras: como ele gosta que lhe falem (tom, tamanho, língua, formato, o que o irrita), preferências e hábitos, o que tem e usa (servidores, apps, casa), o trabalho, projetos e rotinas, e factos pessoais que ele próprio partilha. ' +
  'Não guardes: o pedido do momento ("atualiza o X"), estados que mudam (um disco cheio hoje), o que só está na conversa por acaso, o que o Jarvis disse sem ele confirmar, passwords, chaves, tokens ou números de contas e documentos, nem valores de saúde (ficam na área da saúde). ' +
  'Cada memória tem "how": "said" quando ele o disse ou pediu claramente; "inferred" quando é uma dedução tua do jeito dele (ex.: corta sempre as respostas longas). Só deduzes quando o padrão aparece pelo menos duas vezes, ou confirma uma dedução que já está na memória — nesse caso atualiza-a para "said" se ele o disse, ou mantém-na. Na dúvida, não guardes. ' +
  'Se ele pedir para lembrar algo, guarda ("said"); se pedir para esquecer, remove; se algo que sabes mudou ou ficou errado, atualiza (não dupliques). Escreve cada memória numa frase curta em português europeu, na terceira pessoa ("Prefere respostas curtas e diretas"). ' +
  'kind: "STYLE" para como falar com ele, "ABOUT" para o resto. Quase sempre não há nada novo: então devolve listas vazias. ' +
  'Responde só com JSON, sem mais nada: {"add": [{"kind": "STYLE"|"ABOUT", "how": "said"|"inferred", "text": "..."}], "update": [{"id": "<id>", "how": "said"|"inferred", "text": "..."}], "remove": ["<id>"]}';

/** A memória atual, uma por linha, com o id, o tipo e de onde veio. */
export const knownMemories = (
  memories: Pick<UserMemory, 'id' | 'kind' | 'text' | 'source'>[],
) =>
  memories.length
    ? memories
        .map((item) => `${item.id} [${item.kind}, ${item.source}] ${item.text}`)
        .join('\n')
    : '(vazia)';

/**
 * O pedido ao modelo: a memória atual (com ids) e as mensagens dele na conversa. Só as
 * dele: uma resposta do Jarvis pode trazer texto de um email ou de uma página (e ficava
 * na memória, nas instruções de todas as conversas seguintes). Com `focus` (ele pediu
 * agora para lembrar ou esquecer), o resto é só contexto.
 */
export function learnRequest(
  memories: Pick<UserMemory, 'id' | 'kind' | 'text' | 'source'>[],
  conversation: LearnEntry[],
  focus?: string,
): string {
  const lines = conversation
    .filter((entry) => entry.role === 'user')
    .map((entry) => `[Utilizador] ${entry.content.slice(0, 3000)}`)
    .join('\n\n');
  return [
    `MEMÓRIA ATUAL:\n${knownMemories(memories)}`,
    lines
      ? `${focus ? 'MENSAGENS DELE ANTES (só contexto)' : 'AS MENSAGENS DELE'}:\n${lines}`
      : '',
    focus ? `O QUE ELE ESCREVEU AGORA:\n${focus.slice(0, 4000)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n---\n\n');
}
