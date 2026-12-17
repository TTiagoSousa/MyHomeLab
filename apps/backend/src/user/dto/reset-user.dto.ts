import { IsString, MaxLength } from 'class-validator';

export class ResetUserDto {
  /** Tem de ser "APAGAR", escrito por ele. */
  @IsString()
  @MaxLength(20)
  confirm: string;

  @IsString()
  @MaxLength(72)
  password: string;
}
