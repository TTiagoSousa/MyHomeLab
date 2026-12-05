import { diskNoticeStep } from './diskNoticeStep';

describe('diskNoticeStep', () => {
  it('avisa a primeira vez', () => {
    expect(diskNoticeStep(null, 91)).toBe(true);
  });

  it('dentro do mesmo degrau de 5% não volta a avisar', () => {
    expect(diskNoticeStep(91, 92)).toBe(false);
    expect(diskNoticeStep(91, 94.9)).toBe(false);
  });

  it('subir para o degrau seguinte avisa', () => {
    expect(diskNoticeStep(91, 95)).toBe(true);
    expect(diskNoticeStep(94, 99)).toBe(true);
  });

  it('descer não avisa', () => {
    expect(diskNoticeStep(96, 90)).toBe(false);
  });
});
