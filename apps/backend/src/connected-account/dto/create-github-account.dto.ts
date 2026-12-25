import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class CreateGithubAccountDto {
  @IsOptional()
  @IsString()
  @MaxLength(60)
  displayName?: string;

  /** O token pessoal (fine-grained "github_pat_…" ou clássico "ghp_…"). */
  @IsString()
  @MinLength(20)
  @MaxLength(400)
  token: string;
}
