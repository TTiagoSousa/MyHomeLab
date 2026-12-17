import { IsBoolean, IsOptional } from 'class-validator';

export class SetInstanceModeDto {
  /** true = pôr em espera; false = ativar. */
  @IsBoolean()
  standby: boolean;

  /** Para ativar tem de vir true: confirmou que o original já não corre. */
  @IsOptional()
  @IsBoolean()
  confirm?: boolean;
}
