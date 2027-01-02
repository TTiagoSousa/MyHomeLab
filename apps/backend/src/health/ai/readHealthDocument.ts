import type { AiClient } from 'src/ai-credential/ai-client';
import { SUBAGENT_MODEL } from 'src/assistant/claude-agent.client';
import { EXAM_KINDS } from '../dto/save-health-logs.dto';

export const DOCUMENT_KINDS = [
  'REPORT',
  'PRESCRIPTION',
  'CERTIFICATE',
  'REFERRAL',
  'INVOICE',
  'OTHER',
] as const;

export interface ReadHealthDocument {
  type: 'LAB' | 'IMAGING' | 'OTHER';
  kind: string;
  title: string | null;
  date: string | null;
  issuer: string | null;
  summary: string | null;
  conditionId: string | null;
}

const TOOL_NAME = 'classify_health_document';

const SYSTEM_PROMPT =
  'Recebes um documento de saúde (PDF ou fotografia) e dizes o que é, com a ferramenta ' +
  `${TOOL_NAME}. Regras: ` +
  '1) type: LAB para resultados de análises clínicas (sangue, urina…), IMAGING para relatórios de exames ' +
  '(radiografia, ecografia, TAC, ressonância, ECG, endoscopia), OTHER para o resto. ' +
  `2) kind: em IMAGING um de ${EXAM_KINDS.join(', ')}; em OTHER um de ${DOCUMENT_KINDS.join(', ')} ` +
  '(REPORT = relatório ou nota de alta, PRESCRIPTION = receita, CERTIFICATE = atestado ou declaração, ' +
  'REFERRAL = credencial ou pedido de exames, INVOICE = fatura ou recibo); em LAB usa OTHER. ' +
  '3) title: um nome curto e claro (ex: "Nota de alta — pneumonia", "Receita de amoxicilina"). ' +
  '4) date em AAAA-MM-DD. issuer: hospital, clínica ou serviço que o passou (nunca nomes de pessoas). ' +
  '5) summary: 2 a 4 frases simples em português de Portugal sobre o que o documento diz, sem inventar. ' +
  '6) Nunca copies nome, morada, números de utente, de processo ou de beneficiário. ' +
  '7) conditionId: o id do problema da lista dada a que o documento diz claramente respeito, ou null.';

/**
 * Lê um documento de saúde com o Claude e diz o que é: análises e exames seguem depois
 * para a leitura própria deles; o resto traz logo o título, a data e o resumo. Não
 * guarda nada.
 */
export async function readHealthDocument(
  ai: AiClient,
  file: { buffer: Buffer; mimetype: string },
  conditions: { id: string; name: string }[],
): Promise<ReadHealthDocument> {
  const data = file.buffer.toString('base64');
  const isPdf = /pdf/i.test(file.mimetype);
  const response = await ai.messages.create({
    model: SUBAGENT_MODEL,
    system: SYSTEM_PROMPT,
    structured: {
      name: TOOL_NAME,
      schema: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['LAB', 'IMAGING', 'OTHER'] },
          kind: { type: 'string' },
          title: { type: ['string', 'null'] },
          date: { type: ['string', 'null'] },
          issuer: { type: ['string', 'null'] },
          summary: { type: ['string', 'null'] },
          conditionId: { type: ['string', 'null'] },
        },
        required: ['type', 'kind', 'title', 'date', 'summary', 'conditionId'],
      },
    },
    messages: [
      {
        role: 'user',
        content: [
          isPdf
            ? {
                type: 'document',
                source: { type: 'base64', media_type: 'application/pdf', data },
              }
            : {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: file.mimetype as
                    'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif',
                  data,
                },
              },
          {
            type: 'text',
            text: `Problemas da pessoa: ${
              conditions.length
                ? conditions.map((c) => `${c.id} = ${c.name}`).join('; ')
                : 'nenhum'
            }.`,
          },
        ],
      },
    ],
  });

  const call = response.content.find((block) => block.type === 'tool_use');
  const input = (
    call?.type === 'tool_use' ? call.input : {}
  ) as Partial<ReadHealthDocument>;
  const type =
    input.type === 'LAB' || input.type === 'IMAGING' ? input.type : 'OTHER';
  const kinds: readonly string[] =
    type === 'IMAGING' ? EXAM_KINDS : DOCUMENT_KINDS;
  return {
    type,
    kind: kinds.includes(input.kind ?? '') ? input.kind! : 'OTHER',
    title: input.title?.trim().slice(0, 200) || null,
    date: /^\d{4}-\d{2}-\d{2}$/.test(input.date ?? '') ? input.date! : null,
    issuer: input.issuer?.trim().slice(0, 200) || null,
    summary: input.summary?.trim().slice(0, 4000) || null,
    conditionId: conditions.some((c) => c.id === input.conditionId)
      ? input.conditionId!
      : null,
  };
}
