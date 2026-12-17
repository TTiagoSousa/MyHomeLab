import { AppUpdateStatus } from 'src/generated/prisma/client/client';
import { inWindow, nextWindowStart } from './helpers/installWindow';
import { isMajorJump } from './helpers/updateChecks';
import { verifiedOnce } from './helpers/verifiedOnce';
import { boardMoveAllowed } from './helpers/boardMoveAllowed';

describe('janela de instalação', () => {
  it('início = fim é o dia inteiro', () => {
    const date = new Date('2026-12-11T10:00:00Z');
    expect(inWindow('02:00-02:00', date)).toBe(true);
    expect(nextWindowStart('02:00-02:00', date)).toBe(date);
  });

  it('continua a respeitar as janelas normais', () => {
    expect(inWindow('02:00-06:00', new Date('2026-12-11T03:00:00Z'))).toBe(
      true,
    );
    expect(inWindow('02:00-06:00', new Date('2026-12-11T10:00:00Z'))).toBe(
      false,
    );
  });
});

describe('isMajorJump', () => {
  it('versão desconhecida conta como major (pede a aprovação)', () => {
    expect(isMajorJump('?', '0.5.0')).toBe(true);
    expect(isMajorJump('?', '2.0.0')).toBe(true);
  });

  it('os casos de sempre', () => {
    expect(isMajorJump('1.9.0', '2.0.0')).toBe(true);
    expect(isMajorJump('1.9.0', '1.10.0')).toBe(false);
  });

  it('antes da 1.0, um 0.y novo é major e uma correção não', () => {
    expect(isMajorJump('0.107', '0.108')).toBe(true);
    expect(isMajorJump('0.9.2', '0.10.0')).toBe(true);
    expect(isMajorJump('0.18.3', '0.18.4')).toBe(false);
    expect(isMajorJump('0.18.4', '0.18.4')).toBe(false);
    expect(isMajorJump('0.18.4', '1.0.0')).toBe(true);
  });
});

describe('verifiedOnce', () => {
  const base = {
    status: AppUpdateStatus.WAITING,
    afterChecks: null,
    verifyStartedAt: null,
  };

  it('em Waiting à espera da aprovação ainda pode passar a Verifying', () => {
    expect(verifiedOnce(base)).toBe(false);
  });

  it('em Waiting depois de uma verificação não volta sozinha', () => {
    expect(verifiedOnce({ ...base, afterChecks: [] })).toBe(true);
    expect(verifiedOnce({ ...base, verifyStartedAt: new Date() })).toBe(true);
  });

  it('noutros estados não conta', () => {
    expect(
      verifiedOnce({
        ...base,
        status: AppUpdateStatus.READY,
        verifyStartedAt: new Date(),
      }),
    ).toBe(false);
  });
});

describe('boardMoveAllowed (também no update_set_status)', () => {
  const update = (status: AppUpdateStatus) => ({
    status,
    verifyStartedAt: null,
    installStartedAt: null,
  });

  it('uma feita não reabre', () => {
    expect(
      boardMoveAllowed(update(AppUpdateStatus.DONE), AppUpdateStatus.READY),
    ).toBe(false);
  });

  it('em Verifying só fecha ou espera por ele', () => {
    expect(
      boardMoveAllowed(
        update(AppUpdateStatus.VERIFYING),
        AppUpdateStatus.READY,
      ),
    ).toBe(false);
    expect(
      boardMoveAllowed(
        update(AppUpdateStatus.VERIFYING),
        AppUpdateStatus.WAITING,
      ),
    ).toBe(true);
  });
});
