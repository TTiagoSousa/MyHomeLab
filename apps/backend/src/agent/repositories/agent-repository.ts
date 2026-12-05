import {
  Agent,
  AgentEffort,
  AgentModel,
} from 'src/generated/prisma/client/client';

export interface AgentData {
  name: string;
  description: string;
  prompt: string | null;
  extraPrompt: string | null;
  model: AgentModel;
  effort: AgentEffort;
  tools: string[];
  reportsToId: string | null;
  color: number;
  isActive: boolean;
}

export interface NewAgent extends AgentData {
  id?: string;
  key: string;
  template: string | null;
  position: number;
}

/** O que aponta para a chave de um agente noutras tabelas (o que apagá-lo toca). */
export interface AgentReferences {
  /** Os disparos dele: passam ao chefe, desligados. */
  schedules: { id: string; title: string; enabled: boolean }[];
  /** Os workflows com ele como agente por defeito: ficam sem agente por defeito. */
  workflows: { id: string; name: string }[];
  /** Os workflows com um passo de agente que o escolhe: ficam por rever (falham até se mudar). */
  workflowNodes: { id: string; name: string }[];
  /** As permissões por app (AgentAppAccess): apagam-se. */
  appAccess: number;
  /** As ligações de documentos a ele (DocLink AGENT): apagam-se. */
  docLinks: number;
  /** Os projetos em que trabalha (Project.agentKeys): sai da lista. */
  projects: { id: string; name: string }[];
}

/** O que se mudou ao apagar: as referências e quantos da equipa passaram ao chefe. */
export interface AgentDeletion extends AgentReferences {
  team: number;
}

export interface AgentRepository {
  /** A equipa toda, pela ordem da página. */
  findTeam(userId: string): Promise<Agent[]>;
  findById(userId: string, id: string): Promise<Agent | null>;
  /** Cria a equipa inicial; se outro pedido já a criou, não duplica. */
  createTeam(userId: string, agents: NewAgent[]): Promise<void>;
  create(userId: string, agent: NewAgent): Promise<Agent>;
  update(id: string, data: Partial<AgentData>): Promise<Agent>;
  /** O que aponta para a chave do agente (o que apagá-lo toca). */
  findReferences(userId: string, key: string): Promise<AgentReferences>;
  /**
   * Apaga e passa a equipa dele para o chefe dele, e limpa o que apontava para a chave
   * (ver AgentReferences). Devolve o que mudou.
   */
  delete(agent: Agent, bossKey: string): Promise<AgentDeletion>;
  /** A chave do agente ativo que tem esta ferramenta, para a atividade automática. */
  findOwnerOfTool(userId: string, tool: string): Promise<string | null>;
}
