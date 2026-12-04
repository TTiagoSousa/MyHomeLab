import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';
import { CreateEmailRuleDto } from '../dto/create-email-rule.dto';

function collectMessages(errors: ValidationError[]): string[] {
  return errors.flatMap((error) => [
    ...Object.values(error.constraints ?? {}),
    ...collectMessages(error.children ?? []),
  ]);
}

/**
 * Valida o que vem de fora do controller (ex.: as ferramentas do agente) com as mesmas
 * regras do DTO: só ficam os campos que o DTO aceita (nada de id, accountId ou order) e
 * os mesmos limites de tamanho. Todos os campos do DTO são opcionais, por isso serve
 * tanto para criar como para alterar. Lança com a lista de erros se algo falhar.
 */
export async function parseEmailRuleInput(
  input: object,
): Promise<CreateEmailRuleDto> {
  const instance = plainToInstance(CreateEmailRuleDto, input);
  const errors = await validate(instance, {
    whitelist: true,
    forbidUnknownValues: true,
  });
  if (errors.length) {
    throw new Error(collectMessages(errors).join('; '));
  }
  // A instância traz todos os campos da classe (a undefined); fica só o que veio.
  return Object.fromEntries(
    Object.entries(instance).filter(([, value]) => value !== undefined),
  );
}
