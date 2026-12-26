import { AppUpdateStatus } from 'src/generated/prisma/client/client';
import { failInstead } from './failInstead';

describe('failInstead', () => {
  const installing = {
    status: AppUpdateStatus.VERIFYING,
    failOnProblem: true,
    workflowCleared: true,
  };

  it('uma pergunta durante a instalação, com "Se falhar: Failed", fica Failed com o motivo', () => {
    const data = failInstead(installing, {
      status: AppUpdateStatus.WAITING,
      question: 'A verificação achou um problema',
    });
    expect(data.status).toBe(AppUpdateStatus.FAILED);
    expect(data.result).toBe('A verificação achou um problema');
    expect(data.question).toBeNull();
    expect(data.failOnProblem).toBe(false);
  });

  it('sem a opção continua a perguntar', () => {
    const data = failInstead(
      { ...installing, failOnProblem: false },
      { status: AppUpdateStatus.WAITING, question: 'x' },
    );
    expect(data.status).toBe(AppUpdateStatus.WAITING);
  });

  it('fora da instalação (o estudo) não muda nada', () => {
    const data = failInstead(
      { ...installing, status: AppUpdateStatus.STUDYING },
      { status: AppUpdateStatus.WAITING, question: 'x' },
    );
    expect(data.status).toBe(AppUpdateStatus.WAITING);
  });
});
