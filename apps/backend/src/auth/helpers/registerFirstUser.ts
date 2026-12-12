import { ForbiddenException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaUserRepository } from 'src/user/repositories/prisma/prisma-user-repository';
import { CreateUserDto } from 'src/user/dto/create-user.dto';

const CLOSED =
  'O registo está fechado. Pede a um administrador para te criar a conta.';

/**
 * O registo público só existe para criar o primeiro utilizador, que fica ADMIN — é
 * assim que o instalador deixa a conta pronta. A partir daí as contas criam-se no
 * painel de Admin (POST /user). Aberto, qualquer pessoa que chegasse à app pela
 * internet criava conta, e o assistente não separa os dados entre utilizadores.
 * A verificação e a criação vão juntas, com trinco (createFirstAdmin): dois registos
 * ao mesmo tempo não ficam os dois administradores.
 */
export async function registerFirstUser(
  dto: CreateUserDto,
  userRepository: PrismaUserRepository,
) {
  if ((await userRepository.count()) > 0) throw new ForbiddenException(CLOSED);
  const hashedPassword = await bcrypt.hash(dto.password, 12);
  const created = await userRepository.createFirstAdmin({
    username: dto.username,
    hashedPassword,
  });
  if (!created) throw new ForbiddenException(CLOSED);
  const { hashedPassword: _, ...user } = created;
  return user;
}
