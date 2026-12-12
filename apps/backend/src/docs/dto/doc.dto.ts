import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  DocKind,
  DocLinkType,
  DocOwner,
} from 'src/generated/prisma/client/client';

export class DocLinkDto {
  @IsEnum(DocLinkType)
  type!: DocLinkType;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  targetId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  label!: string;
}

export class CreateDocDto {
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title!: string;

  @IsOptional()
  @IsEnum(DocKind)
  kind?: DocKind;

  @IsOptional()
  @IsString()
  @MaxLength(200_000)
  content?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  summary?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => DocLinkDto)
  links?: DocLinkDto[];

  /** A secção do utilizador onde fica (null = nas automáticas). */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  sectionId?: string | null;

  /** O documento-pai: fica por baixo dele, na secção dele (null = sem pai). */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  parentId?: string | null;
}

export class UpdateDocDto {
  /**
   * O `updatedAt` do documento quando a edição começou: se entretanto mudou
   * (noutro separador ou pelo Jarvis), a gravação é recusada com 409.
   */
  @IsOptional()
  @IsDateString()
  baseUpdatedAt?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsEnum(DocKind)
  kind?: DocKind;

  @IsOptional()
  @IsString()
  @MaxLength(200_000)
  content?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  summary?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => DocLinkDto)
  links?: DocLinkDto[];

  /** A secção do utilizador onde fica (null = nas automáticas). */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  sectionId?: string | null;

  /** O documento-pai: fica por baixo dele, na secção dele (null = sem pai). */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  parentId?: string | null;
}

export class ListDocsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsEnum(DocKind)
  kind?: DocKind;

  @IsOptional()
  @IsEnum(DocLinkType)
  linkType?: DocLinkType;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  targetId?: string;

  @IsOptional()
  @IsEnum(DocOwner)
  owner?: DocOwner;

  @IsOptional()
  @IsIn(['recent', 'title'])
  sort?: 'recent' | 'title';
}

export class ApproveDocProposalDto {
  /** O utilizador pode acertar o texto antes de aprovar. */
  @IsOptional()
  @IsString()
  @MaxLength(200_000)
  content?: string;
}

export class CreateDocSectionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  @Matches(/^(?!\s*\.+\s*$)/, {
    message: 'O nome da pasta não pode ser só pontos',
  })
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  parentId?: string | null;
}

/** A ordem nova entre irmãos (arrastar e largar): os ids pela ordem em que ficam. */
export class ReorderDocsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsString({ each: true })
  sections?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @IsString({ each: true })
  docs?: string[];
}

export class UpdateDocSectionDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  @Matches(/^(?!\s*\.+\s*$)/, {
    message: 'O nome da pasta não pode ser só pontos',
  })
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(60)
  parentId?: string | null;
}
