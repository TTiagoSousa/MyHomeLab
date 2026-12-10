import { IsBoolean, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

export class ChatPermissionsQueryDto {
  @IsUUID()
  conversationId!: string;
}

export class ForgetRuleQueryDto extends ChatPermissionsQueryDto {
  @IsOptional()
  @IsString()
  key?: string;
}

export class SetPermissionModeDto {
  @IsIn(['ask', 'auto'])
  mode!: 'ask' | 'auto';
}

export class ApproveChatApprovalDto {
  @IsOptional()
  @IsBoolean()
  remember?: boolean;
}
