import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  AgentDeletion,
  AgentRepository,
} from '../repositories/agent-repository';

/**
 * Apaga um agente; quem lhe respondia passa a responder ao chefe dele, os disparos dele
 * passam ao chefe (desligados) e o que apontava para a chave dele sai (ver
 * AgentRepository.delete). Devolve o que mudou.
 */
export async function deleteTeamAgent(
  id: string,
  repository: Pick<AgentRepository, 'findById' | 'delete'>,
  userId: string,
): Promise<AgentDeletion> {
  const agent = await repository.findById(userId, id);
  if (!agent) throw new NotFoundException('Agente não encontrado');
  if (!agent.reportsToId) {
    throw new BadRequestException('O CEO não se pode apagar');
  }
  const boss = await repository.findById(userId, agent.reportsToId);
  return repository.delete(agent, boss?.key ?? 'ceo');
}
