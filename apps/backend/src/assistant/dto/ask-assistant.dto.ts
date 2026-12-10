import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class AskAssistantDto {
  /** Pode vir vazia quando traz ficheiros. */
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  message?: string;

  /** A conversa onde continuar. Sem ela (e sem newConversation), continua a mais recente. */
  @IsOptional()
  @IsUUID()
  conversationId?: string;

  // Em multipart (com ficheiros) chega como texto.
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  newConversation?: boolean;

  /** Um id por envio (o browser gera-o): o mesmo envio repetido não corre duas vezes. */
  @IsOptional()
  @IsUUID()
  requestId?: string;
}

/** Uma conversa nova, antes da primeira mensagem (o título sai dela). */
export class CreateConversationDto {
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  message?: string;
}

export class RenameConversationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  title: string;
}

/** Continuar depois de um cartão aprovado no botão. */
export class ContinueAfterCardDto {
  @IsUUID()
  approvalId!: string;

  @IsOptional()
  @IsUUID()
  requestId?: string;
}
