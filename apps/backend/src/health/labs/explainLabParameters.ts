import type { AiClient } from 'src/ai-credential/ai-client';
import { SUBAGENT_MODEL } from 'src/assistant/claude-agent.client';

export interface LabParameterToExplain {
  key: string;
  name: string;
  unit: string | null;
}

const TOOL_NAME = 'save_explanations';

const SYSTEM_PROMPT =
  'Explicas parâmetros de análises clínicas a uma pessoa sem formação médica, em português europeu. ' +
  'Para cada parâmetro, uma ou duas frases curtas: o que mede e para que serve olhar para ele. ' +
  'Sem números de referência (cada laboratório tem os seus), sem diagnósticos e sem conselhos. ' +
  `Responde com a ferramenta ${TOOL_NAME}, um registo por chave recebida.`;

/**
 * Pede ao Claude a explicação em palavras simples de parâmetros que ainda não têm
 * (o (i) da tabela das análises). Só vão as chaves, os nomes e as unidades — nunca
 * os valores da pessoa.
 */
export async function explainLabParameters(
  ai: AiClient,
  parameters: LabParameterToExplain[],
): Promise<Map<string, string>> {
  const response = await ai.messages.create({
    model: SUBAGENT_MODEL,
    system: SYSTEM_PROMPT,
    structured: {
      name: TOOL_NAME,
      schema: {
        type: 'object',
        properties: {
          explanations: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string' },
                explanation: { type: 'string' },
              },
              required: ['key', 'explanation'],
            },
          },
        },
        required: ['explanations'],
      },
    },
    messages: [
      {
        role: 'user',
        content: parameters
          .map(
            (parameter) =>
              `${parameter.key}: ${parameter.name}${parameter.unit ? ` (${parameter.unit})` : ''}`,
          )
          .join('\n'),
      },
    ],
  });

  const call = response.content.find((block) => block.type === 'tool_use');
  const input = (call?.type === 'tool_use' ? call.input : {}) as {
    explanations?: { key?: string; explanation?: string }[];
  };
  const wanted = new Set(parameters.map((parameter) => parameter.key));
  return new Map(
    (input.explanations ?? [])
      .filter(
        (item) => item.key && wanted.has(item.key) && item.explanation?.trim(),
      )
      .map((item) => [item.key!, item.explanation!.trim().slice(0, 600)]),
  );
}
