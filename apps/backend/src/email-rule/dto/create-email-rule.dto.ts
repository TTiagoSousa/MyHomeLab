import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  ConditionLogic,
  LabelMode,
  MailKind,
  MatchType,
} from 'src/generated/prisma/client/client';
import { EMAIL_RULE_ARCHIVE_MINUTES } from '@myhomelab/shared';

export class EmailRuleLabelPathDto {
  @IsString()
  @MinLength(1)
  @MaxLength(150)
  // TRASH e SPAM são etiquetas do sistema: pô-las manda o email para o lixo ou o spam.
  @Matches(/^(?!\s*(trash|spam)\s*(\/|$))/i, {
    message: 'TRASH e SPAM não podem ser etiquetas de uma regra.',
  })
  path: string;

  @IsOptional()
  @IsEnum(LabelMode)
  labelMode?: LabelMode;
}

export class CreateEmailRuleDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  // --- Condições ---
  @IsOptional()
  @IsEnum(ConditionLogic)
  conditionLogic?: ConditionLogic;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  fromContains?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  subjectContains?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  keywords?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  excludeKeywords?: string[];

  @IsOptional()
  @IsEnum(MatchType)
  matchType?: MatchType;

  @IsOptional()
  @IsEnum(MailKind)
  mailKind?: MailKind;

  /** true = só com anexo; false = só sem anexo; null = tanto faz (limpa o que lá estava). */
  @IsOptional()
  @IsBoolean()
  hasAttachment?: boolean | null;

  // --- Ações imediatas ---
  @IsOptional()
  @IsBoolean()
  markAsRead?: boolean;

  @IsOptional()
  @IsBoolean()
  markAsImportant?: boolean;

  @IsOptional()
  @IsBoolean()
  markAsStarred?: boolean;

  // --- Controlo de execução ---
  @IsOptional()
  @IsBoolean()
  stopProcessing?: boolean;

  // --- Retenção no Inbox ---
  @IsOptional()
  @IsBoolean()
  removeFromInbox?: boolean;

  @IsOptional()
  @IsInt()
  @Min(1)
  removeFromInboxAfterDays?: number | null;

  /** Arquivar só quando o email já tem estes minutos: 30, 60, 240 ou 360. Ganha aos dias. */
  @IsOptional()
  @IsIn([...EMAIL_RULE_ARCHIVE_MINUTES])
  removeFromInboxAfterMinutes?: number | null;

  @IsOptional()
  @IsBoolean()
  removeOnlyIfRead?: boolean;

  @IsOptional()
  @IsBoolean()
  markAsReadOnRemove?: boolean;

  // --- Expiração de Estrela / Importante ---
  @IsOptional()
  @IsInt()
  @Min(1)
  starredExpiresAfterDays?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  importantExpiresAfterDays?: number | null;

  @IsOptional()
  @IsBoolean()
  importantExpiresOnStar?: boolean;

  // --- Caminhos (cada um um percurso completo, ex: "Bancos/Revolut/Saída de dinheiro", com o seu próprio modo) ---
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => EmailRuleLabelPathDto)
  labelPaths?: EmailRuleLabelPathDto[];
}
