import { BadRequestException } from '@nestjs/common';
import { driveLinkTarget } from './driveLinkTarget';

describe('driveLinkTarget', () => {
  it('prefers the fileId from the browser', () => {
    expect(
      driveLinkTarget({ fileId: 'abc123DEF_-', target: 'ignored-target' }),
    ).toBe('abc123DEF_-');
  });

  it('reads the id from a pasted Drive link', () => {
    expect(
      driveLinkTarget({
        target: 'https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp',
      }),
    ).toBe('1AbCdEfGhIjKlMnOp');
  });

  it('refuses when nothing is given', () => {
    expect(() => driveLinkTarget({})).toThrow(BadRequestException);
  });
});
