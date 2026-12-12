import {
  AppAccessLevel,
  ConnectionProvider,
} from 'src/generated/prisma/client/client';
import { AccessTarget, appAccessBlock, setsOf } from './appAccess';

const gmail = (
  id: string,
  email: string,
  levels: Record<string, AppAccessLevel>,
): AccessTarget => ({
  type: 'APP',
  id,
  provider: ConnectionProvider.GMAIL,
  names: [email],
  levels,
});

describe('appAccessBlock', () => {
  it('sem nada guardado para o agente, deixa', () => {
    const targets = [
      gmail('a', 'eu@gmail.com', { outro: AppAccessLevel.NONE }),
    ];
    expect(
      appAccessBlock('create_email_rule', {}, 'email', targets),
    ).toBeNull();
  });

  it('ferramentas que não são de uma app nunca são travadas', () => {
    const targets = [
      gmail('a', 'eu@gmail.com', { email: AppAccessLevel.NONE }),
    ];
    expect(appAccessBlock('board_list', {}, 'email', targets)).toBeNull();
  });

  it('READ deixa ler e não deixa mudar', () => {
    const targets = [
      gmail('a', 'eu@gmail.com', { email: AppAccessLevel.READ }),
    ];
    expect(appAccessBlock('search_emails', {}, 'email', targets)).toBeNull();
    expect(appAccessBlock('create_email_rule', {}, 'email', targets)).toMatch(
      /não pode mudar/,
    );
  });

  it('NONE não deixa nem ler', () => {
    const targets = [
      gmail('a', 'eu@gmail.com', { email: AppAccessLevel.NONE }),
    ];
    expect(appAccessBlock('search_emails', {}, 'email', targets)).toMatch(
      /não pode ler/,
    );
  });

  it('com várias contas, vale a que o agente escolheu', () => {
    const targets = [
      gmail('a', 'pessoal@example.com', { email: AppAccessLevel.WRITE }),
      gmail('b', 'trabalho@example.com', { email: AppAccessLevel.READ }),
    ];
    expect(
      appAccessBlock(
        'create_email_rule',
        { accountEmail: 'pessoal@example.com' },
        'email',
        targets,
      ),
    ).toBeNull();
    expect(
      appAccessBlock(
        'create_email_rule',
        { accountEmail: 'Trabalho@example.com' },
        'email',
        targets,
      ),
    ).toMatch(/trabalho@example.com/);
  });

  it('sem conta escolhida e nenhuma permitida, trava', () => {
    const targets = [
      gmail('a', 'pessoal@example.com', { email: AppAccessLevel.READ }),
      gmail('b', 'trabalho@example.com', { email: AppAccessLevel.READ }),
    ];
    expect(appAccessBlock('create_email_rule', {}, 'email', targets)).toMatch(
      /nenhuma destas apps/,
    );
  });

  it('sem conta escolhida e níveis diferentes, pede a conta', () => {
    const targets = [
      gmail('a', 'pessoal@example.com', { email: AppAccessLevel.WRITE }),
      gmail('b', 'trabalho@example.com', { email: AppAccessLevel.READ }),
    ];
    const block = appAccessBlock('create_email_rule', {}, 'email', targets);
    expect(block).toMatch(/Não sei em que conta/);
    expect(block).toMatch(/pessoal@example.com/);
    expect(appAccessBlock('search_emails', {}, 'email', targets)).toBeNull();
  });

  it('uma conta que não corresponde a nenhuma também pede a conta', () => {
    const targets = [
      gmail('a', 'pessoal@example.com', { email: AppAccessLevel.WRITE }),
      gmail('b', 'trabalho@example.com', { email: AppAccessLevel.NONE }),
    ];
    expect(
      appAccessBlock(
        'search_emails',
        { accountEmail: 'outra@example.com' },
        'email',
        targets,
      ),
    ).toMatch(/Não sei em que conta/);
  });
});

describe('setsOf', () => {
  it('o Proxmox tem os três conjuntos do servidor', () => {
    expect(setsOf('PROXMOX').sort()).toEqual(
      ['server', 'serverControl', 'serverShell'].sort(),
    );
  });
});

describe('apps em que uma ferramenta de outra app mexe', () => {
  const app = (
    provider: ConnectionProvider,
    name: string,
    levels: Record<string, AppAccessLevel>,
  ): AccessTarget => ({
    type: 'APP',
    id: name,
    provider,
    names: [name],
    levels,
  });

  it('o stirling_run não grava num Nextcloud que o agente só pode ler', () => {
    const targets = [
      app(ConnectionProvider.NEXTCLOUD, 'nuvem', {
        pdf: AppAccessLevel.READ,
      }),
    ];
    expect(
      appAccessBlock(
        'stirling_run',
        { inputs: [{ nextcloud_path: 'a.pdf' }] },
        'pdf',
        targets,
      ),
    ).toBeNull();
    expect(
      appAccessBlock(
        'stirling_run',
        { save: { nextcloud: { path: 'b.pdf' } } },
        'pdf',
        targets,
      ),
    ).toMatch(/não pode mudar/);
  });

  it('o update_run não corre num Proxmox que o agente não pode mudar', () => {
    const targets: AccessTarget[] = [
      {
        type: 'SERVER',
        id: 's',
        provider: 'PROXMOX',
        names: ['pve'],
        levels: { updates: AppAccessLevel.READ },
      },
    ];
    expect(appAccessBlock('update_run', {}, 'updates', targets)).toMatch(
      /não pode mudar/,
    );
  });
});
