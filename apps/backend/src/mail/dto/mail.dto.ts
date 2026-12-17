import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { MAIL_ACTIONS, type MailAction } from '../mail.types';

const toBoolean = ({ value }: { value: unknown }) =>
  value === true || value === 'true' || value === '1';

export class MailAccountQueryDto {
  @IsOptional()
  @IsUUID()
  accountId?: string;
}

/** Quantas etiquetas se contam num pedido. */
const MAX_COUNTED_LABELS = 150;

export class MailLabelCountsQueryDto {
  @Transform(({ value }: { value: unknown }) =>
    (typeof value === 'string' ? value : '')
      .split(',')
      .map((pair) => pair.trim())
      .filter(Boolean)
      .map((pair) => {
        const at = pair.indexOf(':');
        return { accountId: pair.slice(0, at), id: pair.slice(at + 1) };
      })
      .filter((item) => item.accountId && item.id),
  )
  @IsArray()
  @ArrayMaxSize(MAX_COUNTED_LABELS)
  items!: { accountId: string; id: string }[];
}

export class ListMailThreadsQueryDto extends MailAccountQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  labelId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(225)
  labelName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  q?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8000)
  cursor?: string;
}

export class MailThreadQueryDto {
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  markRead?: boolean;
}

export class MailAttachmentQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  filename?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  mimeType?: string;
}

export class MailThreadRefDto {
  @IsUUID()
  accountId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  threadId!: string;
}

export class ModifyMailThreadsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => MailThreadRefDto)
  threads!: MailThreadRefDto[];

  @IsIn(MAIL_ACTIONS)
  action!: MailAction;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  addLabelIds?: string[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  removeLabelIds?: string[];
}

export class SaveMailLabelDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(225)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  color?: string | null;
}

/** O envio vem em multipart (por causa dos anexos): os campos chegam como texto. */
export class SendMailDto {
  @IsString()
  @MaxLength(4000)
  to!: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  cc?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4000)
  bcc?: string;

  @IsString()
  @MaxLength(998)
  subject!: string;

  @IsString()
  @MaxLength(500_000)
  text!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  replyToMessageId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  forwardMessageId?: string;

  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  forwardAttachments?: boolean;
}
