import type { AgentTool } from '../claude-agent.client';
import type { TurnMessage } from '../chatTurns';

const time = (at: Date) =>
  at.toLocaleTimeString('pt-PT', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Lisbon',
  });

/**
 * As mensagens que ele escreveu enquanto a equipa trabalha chegam a cada agente com o
 * resultado da ferramenta seguinte (como uma pessoa que lê o chat entre dois passos).
 * Cada agente lê cada mensagem uma vez; o Jarvis responde-lhes no fim, os subagentes
 * adaptam o trabalho se elas o mudarem.
 */
export function withTurnMessages(
  tools: AgentTool[],
  inbox: TurnMessage[] | undefined,
  agentName: string,
  top: boolean,
): AgentTool[] {
  if (!inbox) return tools;
  const seen = new Set<string>();
  const unread = () => {
    const fresh = inbox.filter((message) => !seen.has(message.id));
    for (const message of fresh) {
      seen.add(message.id);
      if (!message.seenBy.includes(agentName)) message.seenBy.push(agentName);
      if (top) message.seenByTop = true;
    }
    if (!fresh.length) return '';
    const lines = fresh
      .map(
        (message) =>
          `<mensagem_nova_dele hora="${time(message.at)}">${message.text}</mensagem_nova_dele>`,
      )
      .join('\n');
    return top
      ? `\n\n${lines}\nEle escreveu isto agora, enquanto a equipa trabalha. Tem-no em conta já: se pede para parar, mudar ou esperar, faz isso (e passa aos subagentes o que lhes diz respeito); se pergunta alguma coisa, responde-lhe na resposta final, junto com o resto.`
      : `\n\n${lines}\nEle escreveu isto ao Jarvis enquanto trabalhas. Se muda o teu trabalho (parar, outro valor, esperar), adapta-te já e diz no relatório o que mudaste; se não te diz respeito, continua.`;
  };
  return tools.map((tool) => ({
    ...tool,
    handler: async (input: unknown) => {
      const result = await tool.handler(input);
      return `${result}${unread()}`;
    },
  }));
}
