import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateHouseDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string | null;
}
