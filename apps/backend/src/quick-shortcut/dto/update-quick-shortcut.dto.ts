import { PartialType } from '@nestjs/mapped-types';
import { CreateQuickShortcutDto } from './create-quick-shortcut.dto';

export class UpdateQuickShortcutDto extends PartialType(
  CreateQuickShortcutDto,
) {}
