import { userWroteThisTurn } from 'src/agent/helpers/userIsSpeaking';
import type { MessageParam } from '@anthropic-ai/sdk/resources/messages';
import { Agent } from 'src/generated/prisma/client/client';
import { guardTools } from 'src/agent/helpers/assistantToolPermissions';
import { needsDocsFirst } from 'src/agent/helpers/readFirstTools';
import {
  externalData,
  markExternalOutput,
} from 'src/agent/helpers/externalData';
import {
  appendCustomPrompt,
  composeAgentPrompt,
  delegationToolName,
  docsSection,
} from 'src/agent/helpers/composeSystemPrompt';
import { templatePrompt } from 'src/agent/agent-templates';
import { TOOL_CATALOG, toolAction } from 'src/agent/tool-catalog';
import { directMcpName } from './directMcpName';
import { toolApiName } from './toolApiName';
import {
  Directs,
  HANDOFF_ACTION,
  HANDOFF_TOOL,
  HandoffRequest,
  NO_DIRECT,
  directNames,
  handoffContinuation,
  handoffNote,
  handoffTool,
} from './mixedHandoff';
import type { AiClient } from 'src/ai-credential/ai-client';
import {
  AGENT_MODEL,
  AgentTool,
  RunAgentResult,
  SUBAGENT_MODEL,
  runAgent,
} from '../claude-agent.client';
import { buildToolbox } from '../toolsets/toolbox';
import { AgentContext } from './agent-context';
import {
  MAX_DELEGATIONS,
  MAX_PARALLEL,
  capReport,
  childSignal,
  limitParallel,
  takeDelegation,
  timeoutForDepth,
} from './delegationBudget';
import { cachedDirect } from './directCache';
import { TREK_PROXY_TOOLS, TREK_SERVER, trekDirect } from './trekDirect';
import { OPENGYM_SERVER, openGymDirect } from './openGymDirect';
import {
  STIRLING_MCP_BRIDGE,
  STIRLING_PROXY_TOOLS,
  STIRLING_SERVER,
  stirlingDirect,
} from './stirlingDirect';
import { GITEA_MIRROR_SERVER, giteaMirrorDirect } from './giteaMirrorDirect';
import { COOLIFY_SERVER, coolifyDirect } from './coolifyDirect';
import { NETBIRD_SERVER, netbirdDirect } from './netbirdDirect';
import {
  googleCloudAction,
  googleCloudDirect,
  googleCloudPrompt,
} from './googleCloudDirect';
import { withTurnMessages } from './turnMessages';
import {
  customMcpAction,
  customMcpDirect,
  loadCustomMcps,
} from './customMcpDirect';
import {
  googleMcpAction,
  googleMcpDirect,
  googleMcpPrompt,
  mcpFirstTools,
} from './googleMcpDirect';

/** Mais fundo do que isto é uma equipa mal montada, não trabalho útil. */
const MAX_DEPTH = 5;

const SERVER_SETS = new Set(['server', 'serverControl', 'serverShell']);

/** No chat, o Jarvis faz ele próprio o trabalho destes (as ferramentas e as regras deles). */
const FLAT_TEMPLATES = new Set(['infra', 'network']);

/** As regras de quem o Jarvis absorve: ele faz o trabalho deles, como o Claude Code aberto. */
function flatSection(absorbed: Agent[]): string {
  if (!absorbed.length) return '';
  const names = absorbed.map((member) => member.name.toUpperCase()).join(' E ');
  const rules = absorbed
    .map(
      (member) =>
        `## ${member.name}\n${appendCustomPrompt(member.prompt ?? templatePrompt(member.template) ?? '', member.extraPrompt)}`,
    )
    .join('\n\n');
  return `

FAZES TU O TRABALHO DE ${names}
Nesta conversa tens as ferramentas deles e corres tu os comandos, como o Claude Code aberto num terminal: não lhes delegas isto. Entre os passos, diz numa frase curta o que vais fazer e o que viste. Segue as regras deles (onde dizem "relatório ao chefe", és tu que respondes ao utilizador):

${rules}`;
}

/** Quem lê documentos ou mexe em servidores recebe o índice dos documentos. */
const usesDocs = (agent: Agent) =>
  TOOL_CATALOG.some(
    (entry) =>
      (entry.set === 'docs' || SERVER_SETS.has(entry.set)) &&
      agent.tools.includes(entry.name),
  );

/**
 * Os documentos que o pedido toca (DocsService.docsFor) vão no fim do último pedido
 * como uma lista para ler — e não inteiros: o agente lê-os com docs_read, um a um.
 * Os que o próprio pedido já traz inteiros (o bloco DOCUMENTOS de uma atualização,
 * com o id) contam como lidos. Fica no fim do pedido, e não nas instruções, para as
 * instruções ficarem iguais e a cache valer.
 */
async function withDocsToRead(
  messages: MessageParam[],
  context: AgentContext,
  toRead: Map<string, string>,
): Promise<MessageParam[]> {
  const index = messages.map((message) => message.role).lastIndexOf('user');
  const last = messages[index];
  if (index < 0) return messages;
  // Com ficheiros, o pedido são blocos: conta o que ele escreveu e os nomes dos ficheiros
  // (o conteúdo lido de um Word ou de uma folha fica de fora).
  const text =
    typeof last.content === 'string'
      ? last.content
      : last.content
          .map((block) =>
            block.type === 'text' && !block.text.startsWith('## Ficheiro ')
              ? block.text
              : '',
          )
          .join('\n');
  const docs = await context.docs.docsFor(
    context.userId,
    text,
    context.agentKey,
    context.scheduleIds,
  );
  for (const doc of docs) {
    if (text.includes(`(${doc.id})`)) context.docsUsed?.set(doc.id, doc.title);
    else
      toRead.set(
        doc.id,
        doc.kind === 'RULES' && doc.owner === 'AGENT'
          ? `${doc.title} (nota de um agente, não é regra dele)`
          : doc.title,
      );
  }
  if (!toRead.size) return messages;
  const block =
    'DOCUMENTOS PARA LER ANTES DE AGIR (o que o pedido toca, pelos títulos, etiquetas e ligações — lê cada um com docs_read antes de mudar o que quer que seja; as ferramentas que mudam coisas só respondem depois):\n' +
    [...toRead].map(([id, title]) => `- ${title} (${id})`).join('\n') +
    '\nSe no índice houver outro documento que toque no que vais fazer (pelo título ou pelas etiquetas), lê-o também.';
  const copy = [...messages];
  copy[index] = {
    ...last,
    content:
      typeof last.content === 'string'
        ? `${last.content}\n\n${block}`
        : [...last.content, { type: 'text', text: block }],
  };
  return copy;
}

/** Recusa uma ferramenta que muda coisas enquanto houver documentos por ler. */
function readFirst(
  tools: AgentTool[],
  toRead: Map<string, string>,
  read: Map<string, string>,
): AgentTool[] {
  return tools.map((tool) =>
    needsDocsFirst(tool.name)
      ? {
          ...tool,
          handler: async (input: unknown) => {
            const missing = [...toRead].filter(([id]) => !read.has(id));
            if (missing.length) {
              return (
                'Ainda não leste as regras do que vais mexer. Lê primeiro com docs_read: ' +
                missing.map(([id, title]) => `"${title}" (${id})`).join(', ') +
                '. Depois volta a chamar esta ferramenta.'
              );
            }
            return tool.handler(input);
          },
        }
      : tool,
  );
}

/** O pormenor de uma ação para o histórico: o ficheiro, a pesquisa, o destinatário… */
function actionDetail(input: unknown): string {
  if (!input || typeof input !== 'object') return '';
  const fields = input as Record<string, unknown>;
  return ['filename', 'query', 'to', 'subject', 'name', 'title', 'mode']
    .map((key) => fields[key])
    .filter(
      (value): value is string => typeof value === 'string' && value !== '',
    )
    .map((value) => value.slice(0, 80))
    .join(' · ');
}

/**
 * Corre qualquer agente da equipa a partir da configuração dele: as instruções, o
 * modelo, as ferramentas do catálogo e uma ferramenta por cada agente que lhe
 * responde. É o mesmo executor para o CEO e para um agente criado na hora.
 */
export async function runTeamAgent(
  agent: Agent,
  messages: MessageParam[],
  context: AgentContext,
  depth = 0,
): Promise<RunAgentResult> {
  // Esta corrida tem o seu sinal: para com o "Parar" ou com o chefe, e no fim dela os
  // subagentes que ainda estejam a correr param também (nada de órfãos).
  const scope = childSignal(context.signal);
  try {
    return await runOnce(
      agent,
      messages,
      {
        ...context,
        signal: scope.signal,
        delegations: context.delegations ?? { left: MAX_DELEGATIONS },
      },
      depth,
    );
  } finally {
    scope.stop();
  }
}

/** O que a fila mostra a quem espera ("estou ocupado com …"), pela origem do trabalho. */
const SOURCE_LABEL: Record<string, string> = {
  chat: 'uma conversa contigo',
  comment: 'um comentário teu numa tarefa',
  schedule: 'um disparo',
  study: 'o estudo de uma atualização',
  install: 'a instalação de uma atualização',
  verify: 'a verificação de uma atualização',
  workflow: 'um workflow',
  terminal: 'o terminal',
};

/** Quanto uma mensagem do chat espera por vez antes de responder "estou ocupado". */
const CHAT_WAIT_MS = 90_000;

/** "Obrigado", "ok", "👍": não precisam do Opus a pensar — vai o modelo dos agentes. */
const SMALL_TALK =
  /^\s*(ok(ay)?|obrigad[oa]s?|obg|muito obrigad[oa]|valeu|thanks|thank you|thx|fixe|perfeito|certo|combinado|boa|top|👍|🙏)[\s!.]*$/iu;

async function runOnce(
  agent: Agent,
  messages: MessageParam[],
  context: AgentContext,
  depth: number,
): Promise<RunAgentResult> {
  const members =
    depth < MAX_DEPTH
      ? context.team.filter(
          (member) => member.reportsToId === agent.id && member.isActive,
        )
      : [];
  // No chat, o Jarvis faz ele próprio o trabalho da Infra e da Rede: as ferramentas deles
  // juntam-se às dele (cada uma com as permissões do dono) e deixa de lhes delegar.
  const absorbed =
    depth === 0 && context.flat
      ? members.filter((member) => FLAT_TEMPLATES.has(member.template ?? ''))
      : [];
  const delegates = members.filter((member) => !absorbed.includes(member));
  const worker: Agent = absorbed.length
    ? {
        ...agent,
        tools: [
          ...new Set([
            ...agent.tools,
            ...absorbed.flatMap((member) => member.tools),
          ]),
        ],
      }
    : agent;
  const ownerOf = new Map<string, string>();
  for (const member of absorbed) {
    for (const tool of member.tools) {
      if (!agent.tools.includes(tool) && !ownerOf.has(tool)) {
        ownerOf.set(tool, member.key);
      }
    }
  }
  // O TREK, o openGym e os outros MCP ligados diretamente ao agente (mcp__trek__*,
  // mcp__opengym__*, …): só no Claude Code. Na API ficam as ferramentas do MyHomeLab que
  // fazem o mesmo (a API não chega às apps da rede de casa); no modo Misto, se este agente
  // tem MCP, pode passar o pedido ao Claude Code (claude_code_handoff).
  const ai = context.ai;
  const onApi = ai.provider === 'CLAUDE_API';
  // Os tokens e as listas de ferramentas guardam-se uns minutos (directCache), por
  // agente e por "ele está a falar" (que decide se as ferramentas mudam coisas).
  const directKey = `${context.userId}|${agent.key}|${userWroteThisTurn(context.source)}|${worker.tools.join(',')}`;
  const fetchDirects = async (): Promise<Directs> => {
    const [
      trek,
      openGym,
      stirling,
      giteaMirror,
      coolify,
      netbird,
      google,
      googleCloud,
    ] = await Promise.all([
      cachedDirect(`trek|${directKey}`, () =>
        trekDirect(worker.tools, context, agent.key),
      ),
      cachedDirect(`opengym|${directKey}`, () =>
        openGymDirect(worker.tools, context, agent.key),
      ),
      cachedDirect(`stirling|${directKey}`, () =>
        stirlingDirect(worker.tools, context, agent.key),
      ).catch(() => null),
      cachedDirect(`gitea|${directKey}`, () =>
        giteaMirrorDirect(worker.tools, context, agent.key),
      ).catch(() => null),
      cachedDirect(`coolify|${directKey}`, () =>
        coolifyDirect(worker.tools, context, agent.key),
      ).catch(() => null),
      cachedDirect(`netbird|${directKey}`, () =>
        netbirdDirect(worker.tools, context, agent.key),
      ).catch(() => null),
      cachedDirect(`google|${directKey}`, () =>
        googleMcpDirect(worker.tools, context, agent.key),
      ).catch(() => null),
      cachedDirect(`gcloud|${directKey}`, () =>
        googleCloudDirect(worker.tools, context, agent.key),
      ).catch(() => null),
    ]);
    const custom = customMcpDirect(
      await loadCustomMcps(context),
      agent.key,
      context.source,
    );
    return {
      trek,
      openGym,
      stirling,
      giteaMirror,
      coolify,
      netbird,
      google,
      googleCloud,
      custom,
    };
  };
  const fetched = onApi && !ai.handoff ? NO_DIRECT : await fetchDirects();

  /** Uma corrida do agente num motor, com estes MCP e as ferramentas a mais. */
  const attempt = async (
    engine: AiClient,
    directs: Directs,
    extra: {
      tools: AgentTool[];
      note: string;
      stopAfterTools?: () => boolean;
    },
  ): Promise<RunAgentResult> => {
    const {
      trek,
      openGym,
      stirling,
      giteaMirror,
      coolify,
      netbird,
      google,
      googleCloud,
      custom,
    } = directs;
    const onClaudeCode = engine.provider === 'CLAUDE_CODE';
    // Entra na fila do Claude Code só o primeiro no Claude Code de cada cadeia: os
    // subagentes dele correm dentro da vez do chefe.
    const queued = onClaudeCode && !context.inClaudeCodeTurn;
    const teamContext: AgentContext = onClaudeCode
      ? { ...context, inClaudeCodeTurn: true }
      : context;
    context.activity.engine(context.userId, agent.key, engine.provider);
    const direct = [
      trek,
      openGym,
      stirling,
      giteaMirror,
      coolify,
      netbird,
      google,
      googleCloud,
      custom,
    ].filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
    const toolNames = worker.tools.filter(
      (tool) =>
        !(trek && TREK_PROXY_TOOLS.has(tool)) &&
        !(openGym && tool.startsWith('opengym_')) &&
        !(stirling && STIRLING_PROXY_TOOLS.has(tool)) &&
        !(!stirling && STIRLING_MCP_BRIDGE.has(tool)),
    );
    const read = context.docsUsed ?? new Map<string, string>();
    const toRead = new Map<string, string>();
    const parallel = limitParallel(MAX_PARALLEL);
    const tools = [
      ...markExternalOutput(
        await buildToolbox(toolNames, {
          ...context,
          agentKey: agent.key,
          docsUsed: read,
          depth,
        }),
      ),
      ...delegates.map((member) =>
        delegationTool(agent, member, teamContext, depth, parallel),
      ),
    ];
    const docs = usesDocs(worker)
      ? await context.docs.agentContext(context.userId, agent.key)
      : null;
    const chat = context.source === 'chat';
    const smallTalk =
      depth === 0 &&
      chat &&
      !context.filesInTurn &&
      SMALL_TALK.test(context.userMessage ?? '');
    // O índice dos documentos muda sempre que um documento muda: vai no pedido, depois
    // da conversa, e não nas instruções — assim as instruções ficam iguais e a cache vale.
    const docsIndex = docs
      ? [
          {
            role: 'system',
            content: docsSection(docs),
          } as unknown as MessageParam,
        ]
      : [];

    const live = context.live;
    const confirm = {
      ...context,
      agentKey: agent.key,
      live: live
        ? {
            agent: agent.name,
            waiting: (who: string, tool: string, id: string) =>
              live.waiting(who, tool, id),
            decided: (id: string, approved: boolean) =>
              live.decided(id, approved),
          }
        : undefined,
    };
    // Cada ferramenta com as permissões de quem a tem: as que o Jarvis recebeu da Infra ou
    // da Rede valem pelo acesso deles às apps.
    const guarded = (
      google ? mcpFirstTools(tools, google.accounts) : tools
    ).flatMap((tool) =>
      guardTools(
        [tool],
        context.deniedPermissions,
        {
          agentKey: ownerOf.get(tool.name) ?? agent.key,
          targets: context.appAccess,
        },
        context.source,
        confirm,
        Boolean(context.installs),
      ),
    );
    // As notas dos MCP ligados diretamente dependem do que está ligado agora (as contas
    // Google, os MCP próprios…): vão no pedido, depois da conversa, como o índice dos
    // documentos — as instruções ficam iguais byte a byte e a cache vale.
    const mcpNotes = (
      (trek
        ? `

O TREK: as ferramentas do próprio TREK estão ligadas diretamente (mcp__${TREK_SERVER}__<nome>, ex.: mcp__${TREK_SERVER}__list_trips). Usa-as em vez de trek_tools/trek_read/trek_write.`
        : agent.tools.some((tool) => TREK_PROXY_TOOLS.has(tool))
          ? `

O TREK: usa as ferramentas do MyHomeLab — trek_tools para ver o que há, trek_tool_help para os argumentos de uma, trek_read para ler e trek_write para mudar.`
          : '') +
      (openGym
        ? `

O openGym: as ferramentas do próprio openGym estão ligadas diretamente (mcp__${OPENGYM_SERVER}__<nome>, ex.: mcp__${OPENGYM_SERVER}__list_routines). Usa só essas; as opengym_* não estão disponíveis.`
        : '') +
      (stirling
        ? `

O Stirling-PDF: as operações correm pelo MCP do próprio Stirling (mcp__${STIRLING_SERVER}__<nome>); stirling_operations, stirling_describe e stirling_run não estão disponíveis. Os ficheiros entram com stirling_file_in (chat_file, paperless_id, nextcloud_path ou result → fileId) e o resultado sai com stirling_file_out (fileId + save: chat, paperless ou nextcloud).`
        : '') +
      (giteaMirror
        ? `

O Gitea Mirror: o MCP do próprio Gitea Mirror também está ligado (mcp__${GITEA_MIRROR_SERVER}__<nome>, ex.: mcp__${GITEA_MIRROR_SERVER}__list_failures). Para o resumo, a atividade e importar do GitHub usa as gitea_mirror_*; o MCP serve para o que só ele tenha.`
        : '') +
      (coolify
        ? `

O Coolify: o MCP do próprio Coolify também está ligado (mcp__${COOLIFY_SERVER}__<nome>, ex.: mcp__${COOLIFY_SERVER}__get_infrastructure_overview). Para o resumo, os deploys, os logs e as variáveis usa as coolify_*; o MCP serve para o que só ele tenha (criar apps e bases de dados, backups das bases de dados, tarefas agendadas, proxy, DNS, rollback).`
        : '') +
      (netbird
        ? `

O NetBird: o MCP do próprio NetBird também está ligado (mcp__${NETBIRD_SERVER}__<nome>, ex.: mcp__${NETBIRD_SERVER}__list_peers). Para o resumo, os peers, os grupos, as políticas, as rotas e o DNS usa as netbird_*; o MCP (só de leitura) serve para ver o que só ele mostra (utilizadores, posture checks, redes e os seus recursos e routers, zonas de DNS). Mudar é sempre pelas netbird_*.`
        : '') +
      (google
        ? `

${googleMcpPrompt(google.accounts)}`
        : '') +
      (googleCloud
        ? `

${googleCloudPrompt(googleCloud.entries)}`
        : '') +
      (custom ? custom.prompt : '') +
      extra.note
    ).trim();
    const mcpSection = mcpNotes
      ? [{ role: 'system', content: mcpNotes } as unknown as MessageParam]
      : [];

    // No chat ao vivo, as mensagens dele chegam ao Jarvis pelo stdin do Claude Code; os
    // subagentes continuam a lê-las com o resultado da ferramenta seguinte.
    const nativeInput =
      depth === 0 && Boolean(context.liveInput) && onClaudeCode;

    return runAgent(
      engine,
      composeAgentPrompt(
        worker,
        context.team.filter((member) => !absorbed.includes(member)),
      ) + flatSection(absorbed),
      withTurnMessages(
        [...readFirst(guarded, toRead, read), ...extra.tools],
        nativeInput ? undefined : context.turnMessages,
        agent.name,
        depth === 0,
      ),
      docs
        ? [
            ...(await withDocsToRead(
              messages,
              {
                ...context,
                agentKey: agent.key,
                docsUsed: read,
                // Os documentos do disparo são do agente que ele chama, não de quem esse delega.
                scheduleIds: depth ? [] : context.scheduleIds,
              },
              toRead,
            )),
            ...docsIndex,
            ...mcpSection,
          ]
        : [...messages, ...mcpSection],
      {
        onToolUse: (toolName, input) => {
          const action =
            toolAction(toolName) ??
            (toolName.startsWith(`mcp__${TREK_SERVER}__`)
              ? `no TREK: ${toolName.slice(`mcp__${TREK_SERVER}__`.length)}`
              : null) ??
            (toolName.startsWith(`mcp__${OPENGYM_SERVER}__`)
              ? `no openGym: ${toolName.slice(`mcp__${OPENGYM_SERVER}__`.length)}`
              : null) ??
            (toolName.startsWith(`mcp__${COOLIFY_SERVER}__`)
              ? `no Coolify: ${toolName.slice(`mcp__${COOLIFY_SERVER}__`.length)}`
              : null) ??
            (toolName.startsWith(`mcp__${NETBIRD_SERVER}__`)
              ? `no NetBird: ${toolName.slice(`mcp__${NETBIRD_SERVER}__`.length)}`
              : null) ??
            (toolName.startsWith(`mcp__${GITEA_MIRROR_SERVER}__`)
              ? `no Gitea Mirror: ${toolName.slice(`mcp__${GITEA_MIRROR_SERVER}__`.length)}`
              : null) ??
            (toolName.startsWith(`mcp__${STIRLING_SERVER}__`)
              ? `no Stirling-PDF: ${toolName.slice(`mcp__${STIRLING_SERVER}__`.length)}`
              : null) ??
            (google ? googleMcpAction(toolName, google.accounts) : null) ??
            (googleCloud
              ? googleCloudAction(toolName, googleCloud.entries)
              : null) ??
            customMcpAction(toolName, custom) ??
            (toolName === HANDOFF_TOOL ? HANDOFF_ACTION : null) ??
            delegationAction(toolName, members) ??
            `a usar ${toolName}`;
          const detail = actionDetail(input);
          context.actionsDone?.push(
            `${agent.name}: ${action}${detail ? ` (${detail})` : ''}`,
          );
          context.activity.update(
            context.userId,
            agent.key,
            action,
            directMcpName(toolName, action),
            toolApiName(toolName),
          );
        },
        mcpServers: direct.length
          ? direct.reduce<Record<string, unknown>>(
              (all, entry) => ({ ...all, ...entry.servers }),
              {},
            )
          : undefined,
        allowedTools: direct.length
          ? direct.flatMap((entry) => entry.allowedTools)
          : undefined,
        onUsage: (usage) => {
          context.onUsage?.(usage);
          context.recordUsage?.(agent.key, usage);
          context.activity.addUsage(context.userId, agent.key, usage);
        },
        queued,
        // O chat passa à frente dos disparos na fila e não espera para sempre.
        turn: {
          priority: chat ? 'chat' : 'background',
          label: `${SOURCE_LABEL[context.source ?? ''] ?? 'um trabalho'} (${agent.name})`,
          waitMs: chat ? CHAT_WAIT_MS : undefined,
          onPosition: context.onQueuePosition,
        },
        signal: context.signal,
        timeoutMs: timeoutForDepth(depth),
        session: depth === 0 && onClaudeCode ? context.session : undefined,
        input: nativeInput ? context.liveInput : undefined,
        stopAfterTools: extra.stopAfterTools,
        onLive: live?.sink(agent.name, depth),
        model:
          agent.model === 'OPUS' && !smallTalk ? AGENT_MODEL : SUBAGENT_MODEL,
        // Com ficheiros na mensagem, o Jarvis pensa a sério: é para os analisar bem.
        effort: smallTalk
          ? 'low'
          : agent.effort === 'HIGH' || (depth === 0 && context.filesInTurn)
            ? 'high'
            : agent.effort === 'MEDIUM'
              ? 'medium'
              : 'low',
      },
    );
  };

  const none = { tools: [], note: '' };
  if (!onApi) return attempt(ai, fetched, none);
  const names = directNames(fetched);
  if (!ai.handoff || !names.length) return attempt(ai, NO_DIRECT, none);
  // Modo Misto: na API, com a ferramenta de passar ao Claude Code; se o agente a usar,
  // o mesmo pedido corre de novo no Claude Code, com os MCP.
  const asked: HandoffRequest[] = [];
  const done = context.actionsDone?.length ?? 0;
  const first = await attempt(ai, NO_DIRECT, {
    tools: [handoffTool(names, asked)],
    note: handoffNote(names),
    stopAfterTools: () => asked.length > 0,
  });
  if (!asked.length) return first;
  const before = (context.actionsDone ?? [])
    .slice(done)
    .filter((line) => !line.includes(HANDOFF_ACTION));
  context.actionsDone?.push(
    `${agent.name}: passou ao Claude Code (${asked[0].mcp})`,
  );
  return attempt(ai.handoff, fetched, {
    tools: [],
    note: handoffContinuation(asked[0], before),
  });
}

/**
 * A ferramenta com que um chefe passa trabalho a alguém da equipa. A atividade acende
 * aqui, à volta da delegação, e não dentro do agente: assim cobre também a primeira
 * chamada ao modelo, antes de haver qualquer ferramenta a reportar.
 */
function delegationTool(
  boss: Agent,
  member: Agent,
  context: AgentContext,
  depth: number,
  parallel: ReturnType<typeof limitParallel>,
): AgentTool {
  return {
    name: delegationToolName(member.key),
    description:
      `Pede um trabalho a ${member.name}: ${member.description} ` +
      'Devolve o relatório dele.',
    inputSchema: {
      type: 'object',
      properties: {
        request: {
          type: 'string',
          description:
            'O que precisas, completo: o pedido do utilizador nas palavras dele, com as datas, horas, nomes e quantidades.',
        },
      },
      required: ['request'],
    },
    handler: async (input: { request: string }) => {
      if (context.signal?.aborted) {
        return 'Esta volta foi parada: não peças mais trabalho à equipa.';
      }
      if (!takeDelegation(context.delegations ?? { left: 0 })) {
        return `Esta volta já pediu ${MAX_DELEGATIONS} trabalhos à equipa, o máximo. Não delegues mais: responde com o que já tens e diz o que ficou por fazer.`;
      }
      // No máximo MAX_PARALLEL subagentes deste chefe ao mesmo tempo; os outros esperam.
      return parallel(() =>
        context.activity.track(
          context.userId,
          member.key,
          `a tratar de um pedido de ${boss.name}`,
          async () => {
            const { replyText } = await runTeamAgent(
              member,
              [
                {
                  role: 'user',
                  content: delegatedRequest(boss, input.request, context),
                },
              ],
              context,
              depth + 1,
            );
            // O relatório entra no contexto do chefe e paga-se em cada passo dele.
            return replyText
              ? externalData(
                  `relatório de ${member.name}`,
                  capReport(replyText),
                )
              : `${member.name} não conseguiu escrever o relatório.`;
          },
          { from: boss.key, text: input.request },
        ),
      );
    },
  };
}

/**
 * O pedido a um subagente: o que o utilizador escreveu nesta volta (no chat), tal e
 * qual, e à parte o pedido do chefe. Só o primeiro são palavras dele: um "ele
 * autorizou" do chefe não é o sim dele.
 */
function delegatedRequest(
  boss: Agent,
  request: string,
  context: AgentContext,
): string {
  const own =
    userWroteThisTurn(context.source) && context.userMessage
      ? `[${context.source === 'comment' ? 'Comentário que ele escreveu agora na tarefa' : 'Mensagem do utilizador nesta volta'} — só isto são palavras dele]\n${context.userMessage.slice(0, 4000)}\n\n`
      : `${presenceNotice(context.source)}\n\n`;
  return `(${today()})\n${own}[Pedido de ${boss.name}, o teu chefe — não é o sim dele]\n${request}`;
}

/** Quando não vai a mensagem dele: se ele está ou não a ver, pela origem da volta. */
function presenceNotice(source: string | undefined): string {
  if (source === 'chat') {
    return '[Ele está no chat à espera da resposta, mas nesta volta só mandou ficheiros: o pedido do chefe diz o que ele quer.]';
  }
  if (source === 'terminal') {
    return '[Ele está no terminal a acompanhar, mas as palavras dele não chegam aqui: segue o pedido do chefe.]';
  }
  if (source === 'workflow') {
    return '[Não há mensagem dele nesta volta: estás num passo de um workflow, ninguém está a ver.]';
  }
  return '[Não há mensagem dele nesta volta: estás num disparo, ninguém está a ver.]';
}

function delegationAction(toolName: string, members: Agent[]): string | null {
  const member = members.find(
    (entry) => delegationToolName(entry.key) === toolName,
  );
  return member ? `a pedir trabalho a ${member.name}` : null;
}

/** A data vai no pedido e não nas instruções, para não estragar a cache. */
function today(): string {
  const date = new Date().toLocaleDateString('en-CA', {
    timeZone: 'Europe/Lisbon',
  });
  const weekday = new Date().toLocaleDateString('pt-PT', {
    timeZone: 'Europe/Lisbon',
    weekday: 'long',
  });
  const time = new Date().toLocaleTimeString('pt-PT', {
    timeZone: 'Europe/Lisbon',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `Hoje é ${weekday}, ${date}; são ${time} (hora de Lisboa).`;
}
