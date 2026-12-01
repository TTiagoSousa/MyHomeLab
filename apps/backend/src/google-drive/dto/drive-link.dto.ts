import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateDriveLinkDto {
  /** O id da pasta ou do ficheiro (escolhido no explorador). */
  @IsOptional()
  @IsString()
  @Matches(/^[\w-]{5,200}$/)
  fileId?: string;

  /** Em alternativa: o link do Drive ou das Folhas (ou o id) da pasta ou do ficheiro. */
  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  target?: string;

  @IsUUID()
  projectId: string;
}

export class BrowseDriveQueryDto {
  /** A pasta: 'root' (O meu disco, por omissão), 'shared' ou o id de uma pasta. */
  @IsOptional()
  @IsString()
  @Matches(/^[\w-]{1,200}$/)
  folderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  pageToken?: string;
}

export class DriveLinksQueryDto {
  @IsOptional()
  @IsUUID()
  projectId?: string;
}
