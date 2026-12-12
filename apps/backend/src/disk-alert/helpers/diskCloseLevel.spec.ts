import { DISK_CLOSE_MARGIN, diskCloseLevel } from './diskCloseLevel';

describe('diskCloseLevel', () => {
  it('fecha só abaixo do limite menos a margem', () => {
    expect(diskCloseLevel(90)).toBe(90 - DISK_CLOSE_MARGIN);
  });

  it('nunca abaixo de 0', () => {
    expect(diskCloseLevel(1)).toBe(0);
  });
});
