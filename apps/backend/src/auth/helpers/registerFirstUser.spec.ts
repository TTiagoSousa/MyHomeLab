import { ForbiddenException } from '@nestjs/common';
import { registerFirstUser } from './registerFirstUser';

describe('registerFirstUser', () => {
  const dto = { username: 'ana', password: 'uma-password-comprida' };

  it('dois registos ao mesmo tempo: o segundo é recusado pela criação com trinco', async () => {
    const repository = {
      count: jest.fn().mockResolvedValue(0),
      createFirstAdmin: jest
        .fn()
        .mockResolvedValueOnce({
          id: 'u1',
          username: 'ana',
          hashedPassword: 'h',
          role: 'ADMIN',
        })
        .mockResolvedValueOnce(null),
    };
    const first = await registerFirstUser(dto, repository as never);
    expect(first).not.toHaveProperty('hashedPassword');
    await expect(
      registerFirstUser({ ...dto, username: 'rui' }, repository as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
