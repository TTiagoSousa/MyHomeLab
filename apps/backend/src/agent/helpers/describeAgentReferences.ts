import { AgentReferences } from '../repositories/agent-repository';

/** Uma linha do que apagar um agente toca, para o cartão e para o resultado. */
export interface AgentReferenceLine {
  field:
    | 'schedules'
    | 'workflows'
    | 'workflowNodes'
    | 'appAccess'
    | 'docLinks'
    | 'projects';
  text: string;
}

const names = (items: { name?: string; title?: string }[]) => {
  const shown = items
    .slice(0, 5)
    .map((item) => `«${item.name ?? item.title ?? ''}»`);
  return items.length > 5
    ? `${shown.join(', ')} e mais ${items.length - 5}`
    : shown.join(', ');
};

/**
 * O que fica diferente ao apagar um agente, uma linha por tipo (só os que têm alguma
 * coisa). `bossName` é quem fica com os disparos.
 */
export function describeAgentReferences(
  references: AgentReferences,
  bossName: string,
): AgentReferenceLine[] {
  const lines: AgentReferenceLine[] = [];
  if (references.schedules.length) {
    lines.push({
      field: 'schedules',
      text: `${references.schedules.length} (${names(references.schedules)}) passam a ${bossName}, desligados`,
    });
  }
  if (references.workflows.length) {
    lines.push({
      field: 'workflows',
      text: `${references.workflows.length} (${names(references.workflows)}) ficam sem agente por defeito`,
    });
  }
  if (references.workflowNodes.length) {
    lines.push({
      field: 'workflowNodes',
      text: `${references.workflowNodes.length} (${names(references.workflowNodes)}) têm um passo dele: falha até se escolher outro agente`,
    });
  }
  if (references.appAccess) {
    lines.push({
      field: 'appAccess',
      text: `${references.appAccess} permissões por app apagadas`,
    });
  }
  if (references.docLinks) {
    lines.push({
      field: 'docLinks',
      text: `${references.docLinks} documentos deixam de estar ligados a ele`,
    });
  }
  if (references.projects.length) {
    lines.push({
      field: 'projects',
      text: `sai de ${references.projects.length} (${names(references.projects)})`,
    });
  }
  return lines;
}
