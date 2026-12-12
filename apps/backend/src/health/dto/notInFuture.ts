import { ValidateBy, ValidationOptions } from 'class-validator';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Um instante ISO que não esteja mais de um dia no futuro (a folga cobre o fuso
 * do browser). Uma data futura por engano passava a âncora dos períodos.
 */
export function NotInFuture(options?: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'notInFuture',
      validator: {
        validate: (value: unknown) =>
          value == null ||
          typeof value !== 'string' ||
          !(Date.parse(value) > Date.now() + DAY_MS),
        defaultMessage: () => 'A data não pode ser no futuro.',
      },
    },
    options,
  );
}
