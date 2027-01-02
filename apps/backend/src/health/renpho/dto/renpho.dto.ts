import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { RunFrequency } from 'src/generated/prisma/client/client';

export class ConnectRenphoDto {
  /** O email da conta RENPHO (as contas só com Google ou Apple não têm senha). */
  @IsEmail()
  @MaxLength(200)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  password!: string;
}

export class UpdateRenphoDto {
  /** Liga ou desliga a sincronização automática. */
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsEnum(RunFrequency)
  runFrequency?: RunFrequency;
}
