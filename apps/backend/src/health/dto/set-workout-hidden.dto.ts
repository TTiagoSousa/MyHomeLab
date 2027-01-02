import { IsBoolean } from 'class-validator';

/** Esconder um treino (não conta nas médias) ou voltar a mostrá-lo. */
export class SetWorkoutHiddenDto {
  @IsBoolean()
  hidden!: boolean;
}
