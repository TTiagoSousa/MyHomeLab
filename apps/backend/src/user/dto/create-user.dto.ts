import { IsString, MaxLength, MinLength } from 'class-validator';

export class CreateUserDto {
  @IsString()
  @MinLength(3)
  username: string;

  // O bcrypt só usa os primeiros 72 bytes: mais do que isso dava uma falsa sensação de força.
  @IsString()
  @MinLength(12)
  @MaxLength(72)
  password: string;
}
